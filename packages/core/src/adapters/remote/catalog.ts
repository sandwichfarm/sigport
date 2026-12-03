import type { CatalogApp } from '../../types.js';

/**
 * Signer apps that pair with a site over Nostr Connect (NIP-46), checked
 * December 2026. Replace or extend with `remote({ catalog })`.
 */
export const SIGNER_APPS: readonly CatalogApp[] = [
  { id: 'amber', name: 'Amber', platforms: 'Android', href: 'https://github.com/greenart7c3/Amber/releases', link: 'download' },
  { id: 'primal', name: 'Primal', platforms: 'Android and iPhone', href: 'https://primal.net/downloads', link: 'download' },
  { id: 'aegis', name: 'Aegis', platforms: 'iPhone (TestFlight beta)', href: 'https://testflight.apple.com/join/DUzVMDMK', link: 'download' },
  { id: 'clave', name: 'Clave', platforms: 'iPhone (TestFlight beta)', href: 'https://github.com/DocNR/clave', link: 'open' },
  { id: 'nsec-app', name: 'Nsec.app', platforms: 'Web, on any device', href: 'https://use.nsec.app', link: 'open' },
  { id: 'keycast', name: 'Keycast', platforms: 'Your own server', href: 'https://github.com/marmot-protocol/keycast', link: 'open' },
];
