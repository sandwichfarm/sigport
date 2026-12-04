/**
 * Plain words for the error codes adapters throw. Codes are `reason:detail`:
 * `denied:` the person or signer said no, `unavailable:` something is not
 * there, `invalid:` something came back wrong.
 *
 * Override any of them with the `messages` option.
 */
export const DEFAULT_MESSAGES: Readonly<Record<string, string>> = {
  'invalid:person': 'That is not an identity. Paste an npub, nprofile, NIP-05 address, or 64-character hex key.',
  'invalid:pairing-code': 'That is not a pairing code. Copy the whole code from your signer app and paste it again.',
  'invalid:password-short': 'Use a longer password.',
  'invalid:password-mismatch': 'The two passwords differ.',
  'denied:passkey-cancelled': 'The passkey was not used.',
  'denied:passkey-mismatch': 'That passkey belongs to a different identity.',
  'denied:passkey-locked': 'Use the passkey again to unlock this identity.',
  'unavailable:relays': 'None of the pairing relays answered. Try again, or change the relays.',
  'unavailable:passkey-secret': 'This passkey cannot sign here. Try another one, or another way to sign in.',
  'unavailable:wallet-missing': 'The wallet is not in this browser any more.',
  'unavailable:wallet-cannot-encrypt': 'The wallet cannot encrypt messages.',
  'unavailable:extension-missing': 'No signing extension was found in this browser.',
  'unavailable:snap-unconfigured': 'MetaMask sign-in is not set up on this site.',
  'denied:usb-chooser-closed': 'No device was picked. Try again and choose your OneKey.',
  'denied:device-rejected': 'You declined on your OneKey.',
  'unavailable:usb-unsupported': 'This browser cannot reach USB devices. Use Chrome or Edge on a computer.',
  'unavailable:usb-unconfigured': 'OneKey over USB is not set up on this site.',
  'unavailable:device-busy': 'Another app is using your OneKey. Close OneKey\'s app or extension and try again.',
  'unavailable:device-unplugged': 'Your OneKey is not connected. Plug it in and try again.',
  'unavailable:device-not-set-up': 'Set up your OneKey first, then try again.',
  'unavailable:device-error': 'Your OneKey could not do that. Try again.',
  'unavailable:firmware-outdated': 'Update your OneKey to sign Nostr events.',
  'unavailable:event-too-large': 'This is too large for your OneKey to sign.',
  'invalid:wallet-key': 'The wallet answered with something that does not check out.',
  'invalid:wallet-signature': 'The wallet answered with something that does not check out.',
  'denied:plaintext-key-persistence': 'This identity cannot be remembered.',
  network: 'The signer did not answer. Check that it is open, then try again.',
  unknown: 'That did not work. Check what you entered and try again.',
};

const NETWORK = /pool|subscription|publish|relay|connect|timeout|websocket/i;

/**
 * Turn anything an adapter threw into words a person can act on.
 *
 * @param reason - What was thrown.
 * @param messages - Overrides for {@link DEFAULT_MESSAGES}.
 * @returns A sentence.
 * @example
 * ```ts
 * describeError(new Error('denied:passkey-cancelled')); // 'The passkey was not used.'
 * ```
 */
export function describeError(reason: unknown, messages: Readonly<Record<string, string>> = {}): string {
  const all = { ...DEFAULT_MESSAGES, ...messages };
  const message = reason instanceof Error ? reason.message : String(reason);
  const known = all[message];
  if (known) return known;
  if (/^(denied|unavailable|invalid):/.test(message)) return all[message.split(':').slice(0, 2).join(':')] ?? all.unknown!;
  if (NETWORK.test(message)) return all.network!;
  return message || all.unknown!;
}
