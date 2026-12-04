import type { App } from '@sigport/apps';
import type { IAccount } from 'applesauce-accounts';

/**
 * Whether a way to sign in works on this page right now.
 *
 * - `ready`: it works.
 * - `missing`: what it needs is not in the page (an extension, a wallet).
 * - `outdated`: it is there, but too old.
 * - `unsupported`: it is there, but cannot sign this way.
 * - `possible`: it may work, but nothing in the page shows it without asking
 *   (a USB device not yet paired). Usable, listed behind "Other sign-in options".
 */
export type Availability = 'ready' | 'missing' | 'outdated' | 'unsupported' | 'possible';

/**
 * What role an adapter plays when the list is ordered. The planner ranks by
 * kind, never by id, so a new adapter only has to say which kind it is.
 *
 * - `extension`: a signer already in the browser. Always listed; disabled when absent.
 * - `remote`: a signer on another device.
 * - `wallet`: a wallet the page detected.
 * - `passkey`: a key from the device's screen lock.
 * - `create`: make a new key here.
 * - `readonly`: watch as someone, sign nothing.
 * - `look`: a throwaway key for trying things.
 */
export type AdapterKind = 'extension' | 'remote' | 'wallet' | 'passkey' | 'create' | 'readonly' | 'look';

/** A 24×24 stroke icon: one SVG path `d` per entry. */
export type IconPaths = readonly string[];

/** One app in an adapter's catalog: an extension, a signer app, a wallet. The lists live in `@sigport/apps`. */
export type CatalogApp = App;

/** A text input an adapter's view asks for. */
export interface Field {
  readonly name: string;
  readonly label: string;
  readonly type?: 'text' | 'password';
  readonly placeholder?: string;
  readonly autocomplete?: string;
  /** Shown in a monospace face: keys, codes, addresses. */
  readonly mono?: boolean;
  /** Pre-filled value. */
  readonly value?: string;
}

/** A button in an adapter's view. */
export interface Action {
  readonly id: string;
  readonly label: string;
  /** Drawn as the main button. */
  readonly primary?: boolean;
  /** Fields that must be filled before the button works. */
  readonly needs?: readonly string[];
  /** Fields this action reads; when set, only these are drawn with the action. */
  readonly fields?: readonly string[];
  /**
   * Do the work. Return an account to sign in with it, or nothing to stay.
   * Throw an `Error` whose message is an error code or plain words.
   */
  readonly run: (context: ActionContext) => Promise<IAccount | void>;
}

/** A pairing code to show while waiting for a signer on another device. */
export interface Pairing {
  /** The button that starts it, such as `Show a pairing code`. */
  readonly label: string;
  /** Start pairing: give the code now, and the account once the signer answers. Stop when `signal` aborts. */
  readonly start: (context: PairingContext) => Promise<{
    readonly uri: string;
    readonly account: Promise<IAccount>;
    /** Resolves if the relay goes away while waiting. sigport then moves to the next relay with a new code. */
    readonly lost?: Promise<unknown>;
  }>;
  /** Start as soon as the view opens, so the code shows without a click. Default `true`. */
  readonly auto?: boolean;
  /**
   * Relays the code can name, tried in order. sigport checks each one and calls
   * `start` with the first that answers as `relay`. The person can change them.
   */
  readonly relays?: readonly string[];
}

/** What a pairing's `start` is given. */
export interface PairingContext extends ActionContext {
  /** The relay that answered, when the pairing declares `relays`. */
  readonly relay?: string;
}

/** A relay being checked before a pairing code names it. */
export interface RelayCheck {
  readonly url: string;
  readonly status: 'waiting' | 'checking' | 'ok' | 'failed';
  /** How long it took to answer, in ms. */
  readonly ms?: number;
}

/**
 * A step an adapter needs before it can sign: a form, a pairing code, or both.
 * The UI draws it from this description, so a new adapter works in every
 * framework without writing UI.
 */
export interface View {
  readonly title: string;
  readonly lede?: string;
  readonly fields?: readonly Field[];
  readonly actions?: readonly Action[];
  readonly pairing?: Pairing;
  /** Small print under the form. */
  readonly note?: string;
}

/** Where detection and adapters look: `globalThis` in a browser. */
export type PageScope = typeof globalThis & Record<string, unknown>;

/** What an adapter is given when it detects. */
export interface DetectContext {
  readonly scope: PageScope;
  /** How long wallets get to announce themselves, in ms. */
  readonly waitMs: number;
}

/** What an adapter is given when it acts. */
export interface ActionContext {
  /** The values of the view's fields, by name. */
  readonly values: Readonly<Record<string, string>>;
  /** Aborts when the person goes back. */
  readonly signal: AbortSignal;
  readonly scope: PageScope;
  /** The app, as signers are told about it. */
  readonly app: AppInfo;
}

/** How the app introduces itself to signers. */
export interface AppInfo {
  readonly name: string;
  readonly url?: string;
  readonly image?: string;
}

/** A remembered account type the adapter restores: applesauce's `IAccountConstructor` shape. */
export interface AccountType {
  readonly type: string;
  fromJSON(json: never): unknown;
}

/**
 * How a remembered account is brought back to life: a passkey prompt, a
 * password, or nothing.
 */
export interface Unlock {
  /** Whether this account must be unlocked before it signs. */
  readonly needs: (account: IAccount) => boolean;
  /** Unlock without a form (a passkey prompt). Called from the person's click. */
  readonly run?: (account: IAccount, context: ActionContext) => Promise<void>;
  /** Unlock with a form (a password). */
  readonly view?: (account: IAccount) => View;
}

/**
 * One way to sign in. An adapter is a plain object: what to call it, how to
 * tell whether it works here, and how to sign in with it.
 *
 * Give it `connect` for one click, `view` for a form or a pairing code, or both
 * (one click when it can, a form when it cannot).
 */
export interface Adapter {
  /** Unique id, such as `extension`. Used in `include` and `exclude`. */
  readonly id: string;
  /** How the list ranks it. */
  readonly kind: AdapterKind;
  /** Row title, such as `Browser extension`. */
  readonly label: string;
  /** Row subtitle, such as `Signer in this browser`. */
  readonly note: string;
  /** A 24×24 stroke icon for the row. */
  readonly icon?: IconPaths;
  /** An image URL for the row, used in place of `icon`. */
  readonly logo?: string;
  /** Where to read about it, and where to get it. */
  readonly links?: { readonly info?: string; readonly download?: string };
  /** Row subtitles for when it cannot be used, by availability. */
  readonly notes?: Partial<Record<Exclude<Availability, 'ready'>, string>>;
  /** Apps that provide this way to sign in. With a catalog, the row gets a square that opens the list. */
  readonly catalog?: readonly CatalogApp[];
  /** How many apps to list before a `Show more` button: a number, `'auto'` (as many as fit the window; the panel's default) or `'none'`. */
  readonly catalogLimit?: number | 'auto' | 'none';
  /** The words on that button, such as `Show {count} more`. The UI's own words by default. */
  readonly catalogMore?: string;
  /** Whether it works on this page. Without `detect`, it is always `ready`. Must not prompt. */
  readonly detect?: (context: DetectContext) => Availability | Promise<Availability>;
  /** Sign in with one click. */
  readonly connect?: (context: ActionContext) => Promise<IAccount>;
  /** Sign in through a form or pairing code. A function receives the app info. */
  readonly view?: View | ((app: AppInfo) => View);
  /** The account types this adapter makes, so remembered ones are restored. */
  readonly accounts?: readonly AccountType[];
  /** How a remembered account of this adapter is unlocked. */
  readonly unlock?: Unlock;
  /** The account `type` string(s) this adapter owns, for labels on remembered accounts. */
  readonly accountTypes?: readonly string[];
  /** Runs once when a sigport instance is created with this adapter: global setup (a relay pool). */
  readonly setup?: (options: { readonly app: AppInfo }) => void;
}

/** How strongly a row is drawn: the likeliest pick, a likely one, or the rest. */
export type Emphasis = 'top' | 'likely' | 'quiet';

/** One row of the planned list. */
export interface PlannedOption {
  readonly id: string;
  readonly kind: AdapterKind;
  readonly emphasis: Emphasis;
  /** False for a row drawn disabled. */
  readonly usable: boolean;
  /** Why a disabled row cannot be used. */
  readonly state?: Exclude<Availability, 'ready'>;
  /** Where a disabled row links: to get it, or to read why. */
  readonly link?: { readonly kind: 'download' | 'info'; readonly href: string };
}

/** The list: what shows, and what waits behind "Other sign-in options". */
export interface Plan {
  readonly shown: readonly PlannedOption[];
  readonly others: readonly PlannedOption[];
}

/** What the planner is given for each adapter. */
export interface Detected {
  readonly id: string;
  readonly kind: AdapterKind;
  readonly availability: Availability;
  readonly links?: Adapter['links'];
}
