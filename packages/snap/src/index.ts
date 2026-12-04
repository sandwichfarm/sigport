import { getBIP44AddressKeyDeriver } from '@metamask/key-tree';
import { DialogType, InvalidParamsError, MethodNotFoundError, UserRejectedRequestError, type OnRpcRequestHandler } from '@metamask/snaps-sdk';
import * as ui from '@metamask/snaps-sdk/jsx';
import * as nip04 from 'nostr-tools/nip04';
import * as nip44 from 'nostr-tools/nip44';
import { finalizeEvent, getPublicKey, verifyEvent, type EventTemplate } from 'nostr-tools/pure';

/**
 * The key at m/44'/1237'/0'/0/0 (NIP-06), so the identity is the one any NIP-06 client derives
 * from the same seed phrase. It is derived on every request and never stored.
 * @returns The 32-byte secret key.
 */
async function secretKey(): Promise<Uint8Array> {
  const node = await snap.request({ method: 'snap_getBip44Entropy', params: { coinType: 1237 } });
  const derived = await (await getBIP44AddressKeyDeriver(node))(0);
  if (!derived.privateKeyBytes) throw new Error('The wallet gave no private key.');
  return derived.privateKeyBytes;
}

/**
 * Whether a value is an unsigned Nostr event: integer `kind` and `created_at`, string `content`,
 * and `tags` made of string arrays.
 * @param value - What the page sent as `event`.
 * @returns True for a well-formed template.
 */
function isTemplate(value: unknown): value is EventTemplate {
  const event = value as EventTemplate | undefined;
  return (
    typeof event === 'object' && event !== null &&
    Number.isInteger(event.kind) && Number.isInteger(event.created_at) &&
    typeof event.content === 'string' && Array.isArray(event.tags) &&
    event.tags.every((tag) => Array.isArray(tag) && tag.every((part) => typeof part === 'string'))
  );
}

/**
 * A required string parameter.
 * @param params - The request's parameters.
 * @param name - The parameter to read.
 * @returns Its value.
 * @throws `InvalidParamsError` unless it is a string.
 */
function stringParam(params: Record<string, unknown>, name: string): string {
  const value = params[name];
  if (typeof value !== 'string') throw new InvalidParamsError(`"${name}" must be a string.`);
  return value;
}

/**
 * A peer's public key: 64 lowercase hex characters, as NIP-01 writes them.
 * @param params - The request's parameters.
 * @returns The `pubkey` parameter.
 * @throws `InvalidParamsError` unless it is 64 lowercase hex characters.
 */
function peerKey(params: Record<string, unknown>): string {
  const value = stringParam(params, 'pubkey');
  if (!/^[0-9a-f]{64}$/.test(value)) throw new InvalidParamsError('"pubkey" must be 64 lowercase hex characters.');
  return value;
}

/**
 * The person sees who asks and what they are signing before anything is signed.
 * @param origin - The site asking.
 * @param event - The event to be signed.
 * @throws `UserRejectedRequestError` unless the person approves.
 */
async function confirmSigning(origin: string, event: EventTemplate): Promise<void> {
  const content = event.content.length > 600 ? `${event.content.slice(0, 600)}…` : event.content;
  const approved = await snap.request({
    method: 'snap_dialog',
    params: {
      type: DialogType.Confirmation,
      content: ui.Box({
        children: [
          ui.Heading({ children: 'Sign this event?' }),
          ui.Text({ children: [ui.Bold({ children: origin }), ` asks to sign a kind ${event.kind} event.`] }),
          ui.Divider({}),
          ui.Copyable({ value: content || '(no text)' }),
        ],
      }),
    },
  });
  if (approved !== true) throw new UserRejectedRequestError();
}

/**
 * Answers the methods in the package README: the browser-extension (NIP-07) shapes, through
 * `wallet_invokeSnap`. Only signing asks the person; MetaMask lets only connected sites call.
 * @param args - The request.
 * @param args.origin - The connected site calling.
 * @param args.request - The JSON-RPC request.
 * @returns The method's result.
 */
export const onRpcRequest: OnRpcRequestHandler = async ({ origin, request }) => {
  const params = (request.params ?? {}) as Record<string, unknown>;
  switch (request.method) {
    case 'getPublicKey':
      return getPublicKey(await secretKey());
    case 'signEvent': {
      if (!isTemplate(params.event)) throw new InvalidParamsError('"event" must be an unsigned event.');
      // Only the template's own fields: a `pubkey`, `id` or `sig` sent along cannot change what is signed.
      // (`created_at` is NIP-01's field name, so it keeps its snake case.)
      const { event: sent } = params;
      const template: EventTemplate = { kind: sent.kind, created_at: sent.created_at, tags: sent.tags, content: sent.content };
      await confirmSigning(origin, template);
      const event = finalizeEvent(template, await secretKey());
      if (!verifyEvent(event)) throw new Error('The signature did not verify.');
      return { id: event.id, pubkey: event.pubkey, created_at: event.created_at, kind: event.kind, tags: event.tags, content: event.content, sig: event.sig };
    }
    case 'nip44.encrypt':
      return nip44.encrypt(stringParam(params, 'plaintext'), nip44.getConversationKey(await secretKey(), peerKey(params)));
    case 'nip44.decrypt':
      return nip44.decrypt(stringParam(params, 'ciphertext'), nip44.getConversationKey(await secretKey(), peerKey(params)));
    case 'nip04.encrypt':
      return nip04.encrypt(await secretKey(), peerKey(params), stringParam(params, 'plaintext'));
    case 'nip04.decrypt':
      return nip04.decrypt(await secretKey(), peerKey(params), stringParam(params, 'ciphertext'));
    default:
      throw new MethodNotFoundError({ method: request.method });
  }
};
