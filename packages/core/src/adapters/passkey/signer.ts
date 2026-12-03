import { BaseAccount, type IAccount, type SerializedAccount } from 'applesauce-accounts';
import { PasswordAccount } from 'applesauce-accounts/accounts';
import type { EventTemplate, NostrEvent } from 'applesauce-core/helpers/event';
import { getPublicKey } from 'applesauce-core/helpers/keys';
import { PrivateKeySigner, type ISigner } from 'applesauce-signers';
import { mapHashToField } from '@noble/curves/abstract/modular.js';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import { restoreCommonFields } from '../_shared/wallet.js';

/** The part of `navigator.credentials` a passkey identity uses. */
export type PasskeyCredentials = Pick<CredentialsContainer, 'create' | 'get'>;

/** How a passkey's secret becomes a key. Changing any of these changes every key derived. */
export interface PasskeyDerivation {
  /** Mixed into the passkey's secret (WebAuthn PRF). Fixed per site, so one passkey always gives one key. */
  readonly salt: string;
  /** HKDF info for turning the secret into a key. */
  readonly info: string;
  /** The site name passkeys are made under. */
  readonly rpName: string;
}

/** sigport's own derivation. Kernl passes its own strings to keep its users' keys. */
export const DEFAULT_DERIVATION: PasskeyDerivation = { salt: 'sigport passkey identity v1', info: 'sigport secp256k1 key v1', rpName: 'sigport' };

const prfSalt = (derivation: PasskeyDerivation): Uint8Array<ArrayBuffer> => sha256(utf8ToBytes(derivation.salt)) as Uint8Array<ArrayBuffer>;

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

/**
 * Turn a passkey's secret into a key: HKDF to 48 bytes, then onto the curve
 * without bias (FIPS 186-5 A.2.1), so no secret is ever rejected.
 */
export function keyFromSecret(secret: Uint8Array, derivation: PasskeyDerivation = DEFAULT_DERIVATION): Uint8Array {
  return mapHashToField(hkdf(sha256, secret, prfSalt(derivation), utf8ToBytes(derivation.info), 48), secp256k1.Point.CURVE().n);
}

/** The secret a passkey returned with an assertion or a creation, when it returned one. */
function secretOf(credential: PublicKeyCredential): Uint8Array | undefined {
  const first = credential.getClientExtensionResults().prf?.results?.first;
  return first ? new Uint8Array(first as ArrayBuffer) : undefined;
}

/** Whether a creation turned the passkey's secret on, even without returning one yet. */
function secretEnabled(credential: PublicKeyCredential): boolean {
  return credential.getClientExtensionResults().prf?.enabled === true;
}

async function prompted<T>(ask: () => Promise<T | null>): Promise<T> {
  try {
    const answer = await ask();
    if (answer) return answer;
  } catch (reason) {
    if (!(reason instanceof DOMException && (reason.name === 'NotAllowedError' || reason.name === 'AbortError'))) throw reason;
  }
  throw new Error('denied:passkey-cancelled');
}

const defaultCredentials = (): PasskeyCredentials => globalThis.navigator.credentials;

/**
 * Use a passkey and read its secret.
 *
 * @param credentials - Where passkeys are asked for.
 * @param credentialId - The passkey to use; any of this site's passkeys when omitted.
 * @returns The passkey's id and the key its secret gives.
 */
async function assert(credentials: PasskeyCredentials, derivation: PasskeyDerivation, credentialId?: string): Promise<{ credentialId: string; key: Uint8Array }> {
  const allowCredentials = credentialId ? [{ type: 'public-key' as const, id: fromBase64url(credentialId) }] : [];
  const credential = await prompted(() =>
    credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials, userVerification: 'required', extensions: { prf: { eval: { first: prfSalt(derivation) } } } } }),
  );
  const passkey = credential as PublicKeyCredential;
  const secret = secretOf(passkey);
  if (!secret) throw new Error('unavailable:passkey-secret');
  return { credentialId: base64url(new Uint8Array(passkey.rawId)), key: keyFromSecret(secret, derivation) };
}

/**
 * A signer whose key exists only while unlocked: the passkey gives it back each
 * time it is used, and nothing writes it down.
 *
 * @example
 * ```ts
 * const signer = new PasskeySigner(credentialId, pubkey);
 * await signer.unlock();
 * ```
 */
export class PasskeySigner implements ISigner {
  private inner: PrivateKeySigner | undefined;

  /**
   * @param credentialId - The passkey, base64url.
   * @param pubkey - The public key it must give.
   */
  constructor(
    readonly credentialId: string,
    readonly pubkey: string,
    readonly derivation: PasskeyDerivation = DEFAULT_DERIVATION,
  ) {}

  /** Whether the key is in memory. */
  get unlocked(): boolean {
    return this.inner !== undefined;
  }

  /** Legacy encryption; refuses while locked. */
  readonly nip04: NonNullable<ISigner['nip04']> = {
    encrypt: async (pubkey, plaintext) => this.held().nip04.encrypt(pubkey, plaintext),
    decrypt: async (pubkey, ciphertext) => this.held().nip04.decrypt(pubkey, ciphertext),
  };

  /** Current encryption; refuses while locked. */
  readonly nip44: NonNullable<ISigner['nip44']> = {
    encrypt: async (pubkey, plaintext) => this.held().nip44.encrypt(pubkey, plaintext),
    decrypt: async (pubkey, ciphertext) => this.held().nip44.decrypt(pubkey, ciphertext),
  };

  private held(): PrivateKeySigner {
    if (!this.inner) throw new Error('denied:passkey-locked');
    return this.inner;
  }

  /**
   * Hold a key for this signer, refusing one that is not its own.
   *
   * @param key - The key a passkey gave.
   * @throws `denied:passkey-mismatch` when the key belongs to someone else.
   */
  hold(key: Uint8Array): void {
    if (getPublicKey(key) !== this.pubkey) throw new Error('denied:passkey-mismatch');
    this.inner = new PrivateKeySigner(key);
  }

  /**
   * Use the passkey to bring the key back. Call it from a click: browsers only
   * show a passkey prompt for a person's own action.
   *
   * @param credentials - Where passkeys are asked for; `navigator.credentials` by default.
   * @throws `denied:passkey-cancelled`, `unavailable:passkey-secret` or `denied:passkey-mismatch`.
   */
  async unlock(credentials: PasskeyCredentials = defaultCredentials()): Promise<void> {
    this.hold((await assert(credentials, this.derivation, this.credentialId)).key);
  }

  /**
   * The public key, known without the passkey.
   *
   * @returns The hex public key.
   */
  async getPublicKey(): Promise<string> {
    return this.pubkey;
  }

  /**
   * Sign with the key in memory.
   *
   * @param template - The event to sign.
   * @returns The signed event.
   * @throws `denied:passkey-locked` until `unlock` succeeded.
   */
  async signEvent(template: EventTemplate): Promise<NostrEvent> {
    return this.held().signEvent(template);
  }
}

/** What a remembered passkey identity keeps: which passkey, never a key. */
export interface PasskeyAccountData {
  readonly credentialId: string;
}

/**
 * An identity whose key a passkey gives back. It is remembered by the
 * passkey's id and public key, and restored locked: the person uses the
 * passkey again to sign in.
 *
 * @example
 * ```ts
 * const identity = await createPasskeyAccount('alice');
 * accounts.addAccount(identity);
 * ```
 */
export class PasskeyAccount extends BaseAccount<PasskeySigner, PasskeyAccountData, { name?: string }> {
  static readonly type = 'passkey';

  /** How remembered accounts of this class turn a passkey's secret into a key. `passkey()` makes a subclass with its own. */
  static derivation: PasskeyDerivation = DEFAULT_DERIVATION;

  /** Whether the passkey was used since the page opened. */
  get unlocked(): boolean {
    return this.signer.unlocked;
  }

  /**
   * Use the passkey to bring the key back.
   *
   * @param credentials - Where passkeys are asked for; `navigator.credentials` by default.
   * @throws `denied:passkey-cancelled`, `unavailable:passkey-secret` or `denied:passkey-mismatch`.
   */
  unlock(credentials?: PasskeyCredentials): Promise<void> {
    return this.signer.unlock(credentials);
  }

  /**
   * The remembered form: the passkey's id.
   *
   * @returns The serialised identity.
   */
  override toJSON(): SerializedAccount<PasskeyAccountData, { name?: string }> {
    return this.saveCommonFields({ signer: { credentialId: this.signer.credentialId } });
  }

  /**
   * Restore a remembered identity, locked.
   *
   * @param json - What `toJSON` wrote.
   * @returns The identity.
   */
  static fromJSON(this: typeof PasskeyAccount, json: SerializedAccount<PasskeyAccountData, { name?: string }>): PasskeyAccount {
    return restoreCommonFields(new this(json.pubkey, new PasskeySigner(json.signer.credentialId, json.pubkey, this.derivation)), json);
  }
}

// The passkey's label names the passkey in a password manager, not the identity: the identity's own profile names it.
function identityFor(credentialId: string, key: Uint8Array, derivation: PasskeyDerivation): PasskeyAccount {
  const signer = new PasskeySigner(credentialId, getPublicKey(key), derivation);
  signer.hold(key);
  return new PasskeyAccount(signer.pubkey, signer);
}

/**
 * Make a new passkey for this site and an identity from it. The passkey is
 * discoverable, so `usePasskeyAccount` finds it again without its id.
 *
 * @param name - What the passkey is called in the person's password manager.
 * @param credentials - Where passkeys are made; `navigator.credentials` by default.
 * @returns The identity, unlocked.
 * @throws `denied:passkey-cancelled` or `unavailable:passkey-secret`.
 * @example
 * ```ts
 * await sigport.signInWith(await createPasskeyAccount('alice'));
 * ```
 */
export async function createPasskeyAccount(name: string, credentials: PasskeyCredentials = defaultCredentials(), derivation: PasskeyDerivation = DEFAULT_DERIVATION): Promise<PasskeyAccount> {
  const created = await prompted(() =>
    credentials.create({
      publicKey: {
        rp: { name: derivation.rpName },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name, displayName: name },
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        extensions: { prf: { eval: { first: prfSalt(derivation) } } },
      },
    }),
  );
  const passkey = created as PublicKeyCredential;
  const credentialId = base64url(new Uint8Array(passkey.rawId));
  const secret = secretOf(passkey);
  if (secret) return identityFor(credentialId, keyFromSecret(secret, derivation), derivation);
  // Some authenticators turn the secret on at creation and only return it on use.
  if (!secretEnabled(passkey)) throw new Error('unavailable:passkey-secret');
  return identityFor(credentialId, (await assert(credentials, derivation, credentialId)).key, derivation);
}

/**
 * Sign in with a passkey this site made before; the browser lets the person pick it.
 *
 * @param credentials - Where passkeys are asked for; `navigator.credentials` by default.
 * @returns The identity, unlocked.
 * @throws `denied:passkey-cancelled` or `unavailable:passkey-secret`.
 * @example
 * ```ts
 * await sigport.signInWith(await usePasskeyAccount());
 * ```
 */
export async function usePasskeyAccount(credentials: PasskeyCredentials = defaultCredentials(), derivation: PasskeyDerivation = DEFAULT_DERIVATION): Promise<PasskeyAccount> {
  const { credentialId, key } = await assert(credentials, derivation);
  return identityFor(credentialId, key, derivation);
}

/**
 * Whether an identity has to be unlocked by the person before it can sign: a
 * password identity before its password, a passkey identity before its passkey.
 *
 * @param account - The identity.
 * @returns True while it is locked.
 * @example
 * ```ts
 * if (!needsUnlock(accounts.active)) await sigport.signInWith(accounts.active);
 * ```
 */
export function needsUnlock(account: IAccount): boolean {
  return (account instanceof PasswordAccount || account instanceof PasskeyAccount) && !account.unlocked;
}
