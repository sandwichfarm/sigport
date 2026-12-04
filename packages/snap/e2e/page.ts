// The page the Flask run drives: sigport's own MetaMask adapter, as an app would use it.
import { metamask, SnapAccount } from '@sigport/core/adapters/metamask';

const snapId = new URLSearchParams(location.search).get('snap') ?? 'local:http://localhost:8080';
const out = document.querySelector('#out') as HTMLPreElement;
const log = (line: string) => (out.textContent += `${line}\n`);

declare global {
  interface Window {
    detect(): Promise<string>;
    connect(): Promise<string>;
    sign(): Promise<unknown>;
    roundTrip(): Promise<string>;
  }
}

let account: SnapAccount | undefined;
const adapter = metamask({ snapId });

window.detect = async () => {
  const state = await adapter.detect({ scope: window as never, waitMs: 1000 } as never);
  log(`detect: ${state}`);
  return state;
};

window.connect = async () => {
  account = (await adapter.connect({} as never)) as SnapAccount;
  log(`pubkey: ${account.pubkey}`);
  return account.pubkey;
};

window.sign = async () => {
  const event = await account!.signer.signEvent({ kind: 1, created_at: Math.floor(Date.now() / 1000), tags: [['t', 'sigport']], content: 'Signed in MetaMask Flask through @sigport/nostr-snap' });
  log(`signed: ${JSON.stringify(event)}`);
  return event;
};

window.roundTrip = async () => {
  const signer = account!.signer;
  const sealed = await signer.nip44.encrypt(account!.pubkey, 'a note to self');
  const opened = await signer.nip44.decrypt(account!.pubkey, sealed);
  const legacy = await signer.nip04.decrypt(account!.pubkey, await signer.nip04.encrypt(account!.pubkey, 'legacy note'));
  log(`nip44: ${opened}; nip04: ${legacy}`);
  return `${opened}|${legacy}`;
};
