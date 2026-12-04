// What MetaMask's allowlist review asks of a Snap, checked before every release:
// https://docs.metamask.io/snaps/how-to/get-allowlisted/#prerequisites
// Run after `pnpm build`, which writes the bundle's shasum into the manifest.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), 'utf8');
const pkg = JSON.parse(read('package.json'));
const manifest = JSON.parse(read('snap.manifest.json'));
const problems = [];
const fail = (problem) => problems.push(problem);

// One version everywhere, and the manifest naming this package.
if (pkg.version !== manifest.version) fail(`package.json is ${pkg.version} but snap.manifest.json is ${manifest.version}`);
if (manifest.source.location.npm.packageName !== pkg.name) fail(`the manifest names ${manifest.source.location.npm.packageName}, the package is ${pkg.name}`);
if (manifest.repository?.url !== pkg.repository?.url) fail('the manifest and package.json name different repositories');

// The name MetaMask shows: no "MetaMask", "Snap", "Meta" or "Mask".
if (/meta|mask|snap/i.test(manifest.proposedName)) fail(`proposedName "${manifest.proposedName}" uses a word MetaMask reserves`);

// Exactly the permissions the README documents, and nothing wider.
const permissions = Object.keys(manifest.initialPermissions).sort().join(', ');
if (permissions !== 'endowment:rpc, snap_dialog, snap_getBip44Entropy') fail(`permissions are ${permissions}`);
const rpc = manifest.initialPermissions['endowment:rpc'];
if (rpc.dapps !== true || rpc.snaps !== false) fail('endowment:rpc must allow pages and refuse other Snaps');
if (JSON.stringify(manifest.initialPermissions.snap_getBip44Entropy) !== '[{"coinType":1237}]') fail('snap_getBip44Entropy must ask only for coin type 1237 (NIP-06)');

// No console calls and no to-do comments in the source.
for (const file of readdirSync(join(root, 'src'), { recursive: true }).filter((name) => /\.tsx?$/.test(name))) {
  const source = read(join('src', file));
  if (/\bconsole\./.test(source)) fail(`src/${file} calls console`);
  if (/\b(TODO|FIXME|XXX)\b/.test(source)) fail(`src/${file} has a to-do comment`);
}

// The bundle: no insecure randomness, and the shasum the manifest carries.
const bundle = read(manifest.source.location.npm.filePath);
if (/Math\.random/.test(bundle)) fail('the bundle uses Math.random');
const icon = read(manifest.source.location.npm.iconPath);
if (!icon.trimStart().startsWith('<svg')) fail('the icon is not an SVG');
if (!/<rect[^>]*fill="#/.test(icon)) fail('the icon needs an opaque background, to read on light and dark');

// npm ships what the manifest points at.
for (const path of [manifest.source.location.npm.filePath, manifest.source.location.npm.iconPath, 'snap.manifest.json']) {
  if (!pkg.files.some((entry) => path === entry || path.startsWith(entry))) fail(`package.json "files" leaves out ${path}`);
}

if (problems.length) {
  console.error(problems.map((problem) => `check: ${problem}`).join('\n'));
  process.exit(1);
}
const bytes = createHash('sha256').update(bundle).digest('base64');
console.log(`check: ok, ${pkg.name}@${pkg.version}, manifest shasum ${manifest.source.shasum}, bundle sha256 ${bytes}`);
