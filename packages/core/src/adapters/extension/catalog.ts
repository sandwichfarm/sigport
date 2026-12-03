import type { CatalogApp } from '../../types.js';

/**
 * Browser extensions that sign for pages (NIP-07), checked December 2026.
 * Replace or extend with `extension({ catalog })`.
 *
 * Every extension sets `window.nostr`; only Alby also announces itself
 * (`window.alby`), so only Alby is marked as installed when found.
 */
export const EXTENSIONS: readonly CatalogApp[] = [
  { id: 'alby', name: 'Alby', platforms: 'Chrome, Brave, Opera, Firefox', href: 'https://getalby.com/alby-extension', link: 'download', detect: (scope) => Boolean(scope.alby) },
  { id: 'nos2x', name: 'nos2x', platforms: 'Chrome, Edge, Brave', href: 'https://chromewebstore.google.com/detail/nos2x/kpgefcfmnafjgpblomihpgmejjdanjjp', link: 'download' },
  { id: 'nos2x-fox', name: 'nos2x-fox', platforms: 'Firefox', href: 'https://addons.mozilla.org/firefox/addon/nos2x-fox/', link: 'download' },
  { id: 'keys-band', name: 'Keys.band', platforms: 'Chrome, Edge, Brave', href: 'https://chromewebstore.google.com/detail/keysband/jdencabhccnfhedpfoojbbdlgmecnlkm', link: 'download' },
  { id: 'soapbox-signer', name: 'Soapbox Signer', platforms: 'Chrome, Firefox', href: 'https://chromewebstore.google.com/detail/soapboxpub-signer/nnodjkgakfpkckcnbacpcjbpmlmbihdd', link: 'download' },
  { id: 'flamingo', name: 'Flamingo', platforms: 'Chrome', href: 'https://getflamingo.org', link: 'download' },
  { id: 'nostash', name: 'Nostash', platforms: 'Safari on iPhone, iPad and Mac', href: 'https://apps.apple.com/app/nostash/id6744309333', link: 'download' },
];
