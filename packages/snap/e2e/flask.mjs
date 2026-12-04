// Drive the built Snap in real MetaMask Flask, through sigport's own MetaMask adapter.
//
//   pnpm --filter @sigport/nostr-snap build
//   pnpm --filter @sigport/nostr-snap e2e <path to an unzipped Flask build for Chrome>
//
// Get Flask from https://github.com/MetaMask/metamask-extension/releases (the
// metamask-chrome-<version>-flask.0.zip asset; check it against SHA256SUMS). The run imports a
// throwaway test phrase, serves the Snap at local:http://localhost:8080, connects a page to it,
// approves installing it, signs one event, and checks the identity against NIP-06.
// SNAP=npm:@sigport/nostr-snap runs it against the published package instead.
// Set SHOTS=<dir> to keep a screenshot of every MetaMask window it answers.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getPublicKey, verifyEvent } from 'nostr-tools/pure';
import { privateKeyFromSeedWords } from 'nostr-tools/nip06';
import { chromium } from 'playwright';

const flask = process.argv[2];
if (!flask) throw new Error('usage: e2e/flask.mjs <unzipped Flask for Chrome>');
const here = new URL('.', import.meta.url).pathname;
const shots = process.env.SHOTS;
const PHRASE = 'leader monkey parrot ring guide accident before fence cannon height naive bean';
const PASSWORD = 'correct-horse-battery';
// Run against the published Snap with SNAP=npm:@sigport/nostr-snap; local by default.
const SNAP = process.env.SNAP ?? 'local:http://localhost:8080';

const say = (line) => process.stdout.write(`${line}\n`);
let shot = 0;
async function snapshot(page, name) {
  if (shots) await page.screenshot({ path: join(shots, `${String(shot++).padStart(2, '0')}-${name}.png`) }).catch(() => {});
}

// The Snap, as mm-snap serves it, and the page that uses it.
const snapServer = SNAP.startsWith('local:') ? spawn('pnpm', ['exec', 'mm-snap', 'serve'], { cwd: join(here, '..'), stdio: 'ignore' }) : undefined;
const page = createServer((request, response) => {
  const file = request.url.startsWith('/page.js') ? join(here, 'dist/page.js') : join(here, 'index.html');
  response.writeHead(200, { 'content-type': file.endsWith('.js') ? 'text/javascript' : 'text/html' });
  response.end(readFileSync(file));
}).listen(8081);

const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sigport-flask-')), {
  channel: 'chromium',
  headless: !process.env.HEADED,
  args: [`--disable-extensions-except=${flask}`, `--load-extension=${flask}`],
});

try {
  // Onboard Flask with the test phrase.
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const extensionId = new URL(worker.url()).host;
  const deadline = Date.now() + 30_000;
  let wallet;
  while (!(wallet = context.pages().find((p) => p.url().includes(extensionId))) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 250));
  if (!wallet) throw new Error('Flask did not open its onboarding');
  await wallet.getByRole('button', { name: 'I accept the risks' }).click();
  await wallet.getByTestId('onboarding-import-wallet').click();
  await wallet.getByTestId('onboarding-import-with-srp-button').click();
  await wallet.getByTestId('srp-input-import__srp-note').click();
  await wallet.keyboard.type(PHRASE, { delay: 5 });
  await wallet.getByTestId('import-srp-confirm').click();
  await wallet.getByTestId('create-password-new-input').fill(PASSWORD);
  await wallet.getByTestId('create-password-confirm-input').fill(PASSWORD);
  await wallet.getByTestId('create-password-terms').check({ force: true });
  await wallet.getByTestId('create-password-submit').click();
  await wallet.getByTestId('passkey-maybe-later-button').click({ timeout: 30_000 });
  await wallet.getByTestId('metametrics-checkbox').click(); // basic usage data starts on; turn it off
  await wallet.getByTestId('metametrics-i-agree').click();
  await wallet.getByTestId('onboarding-complete-done').click({ timeout: 30_000 });
  await snapshot(wallet, 'onboarded');
  say('flask: onboarded with the test phrase');

  // Answer every MetaMask window that opens: connect, install, the signing confirmation.
  const answered = [];
  const APPROVE = ['snap-install-warning-modal-confirm', 'snap-install-scroll', 'confirmation-submit-button', 'snap-dialog-confirm-button', 'confirm-btn', 'page-container-footer-next'];
  // Headless Chromium opens no popup window, so the pending approvals are opened by hand in
  // notification.html, which shows whatever MetaMask is waiting on.
  async function answer(popup) {
    await popup.waitForLoadState();
    for (let round = 0; round < 8 && !popup.isClosed(); round++) {
      await popup.waitForTimeout(1200);
      if (popup.isClosed()) break;
      const html = await popup.content().catch(() => '');
      const ids = [...new Set([...html.matchAll(/data-testid="([^"]+)"/g)].map((m) => m[1]))];
      await snapshot(popup, `popup-${round}`);
      if (process.env.DEBUG) say(`round ${round}: ${ids.join(' ')}`);
      // The wallet's home means nothing is waiting any more.
      if (ids.includes('main-nav-home')) break;
      // Install warnings ask to tick each acknowledgement before their button works.
      for (const box of ids.filter((id) => /checkbox/.test(id) && /snap|warning|privacy/.test(id))) {
        const target = popup.getByTestId(box);
        if (!(await target.isChecked().catch(() => false))) await target.click({ timeout: 3000 }).catch(() => {});
      }
      // The third-party notice: scroll to its end, then Accept (its buttons carry no test id).
      if (ids.includes('snap-privacy-warning-scroll')) {
        await popup.getByTestId('snap-privacy-warning-scroll').click().catch(() => {});
        await popup.getByRole('button', { name: 'Accept', exact: true }).click({ timeout: 5000 }).catch(() => {});
        answered.push('third-party notice');
        continue;
      }
      const next = APPROVE.find((id) => ids.includes(id));
      if (next) {
        answered.push(next);
        await popup.getByTestId(next).click({ timeout: 5000 }).catch(() => {});
      } else if (ids.length) {
        const buttons = await popup.getByRole('button').allInnerTexts().catch(() => []);
        const label = buttons.find((text) => /^(connect|confirm|install|ok|approve|continue)$/i.test(text.trim()));
        if (label) {
          answered.push(label.trim());
          await popup.getByRole('button', { name: label.trim(), exact: true }).first().click({ timeout: 5000 }).catch(() => {});
        } else say(`flask window, nothing to press yet: ${ids.join(' ')} | ${buttons.join(' / ')}`);
      }
    }
  }

  /** Wait for an app call, answering MetaMask whenever it is waiting on the person. */
  async function approving(work) {
    let done = false;
    const result = work.finally(() => (done = true));
    while (!done) {
      await Promise.race([result.catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
      if (done) break;
      const popup = await context.newPage();
      await popup.goto(`chrome-extension://${extensionId}/notification.html`);
      await answer(popup);
      if (!popup.isClosed()) await popup.close();
    }
    return result;
  }

  // The app side.
  const app = await context.newPage();
  await app.goto(`http://localhost:8081/?snap=${encodeURIComponent(SNAP)}`);
  const detected = await app.evaluate(() => window.detect());
  say(`sigport detect: ${detected}`);
  if (detected !== 'ready') throw new Error(`expected MetaMask to be ready, got ${detected}`);

  const pubkey = await approving(app.evaluate(() => window.connect()));
  const expected = getPublicKey(privateKeyFromSeedWords(PHRASE));
  say(`snap pubkey:   ${pubkey}`);
  say(`NIP-06 pubkey: ${expected}`);
  if (pubkey !== expected) throw new Error('the Snap identity is not the NIP-06 identity of the phrase');

  const event = await approving(app.evaluate(() => window.sign()));
  if (!verifyEvent(event) || event.pubkey !== expected) throw new Error(`bad signature: ${JSON.stringify(event)}`);
  say(`signed and verified: ${event.id}`);

  const trip = await approving(app.evaluate(() => window.roundTrip()));
  if (trip !== 'a note to self|legacy note') throw new Error(`cipher round trip gave ${trip}`);
  say('nip44 and nip04 round trip: ok');
  await snapshot(app, 'app');
  say(`flask windows answered: ${answered.join(', ')}`);
  say('flask e2e: ok');
} finally {
  await context.close();
  page.close();
  snapServer?.kill();
}
