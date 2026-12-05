<script>
  import { onMount } from 'svelte';

  /** @type {{ sigport?: import('@sigport/core').Sigport, theme?: 'light' | 'dark' | 'auto', include?: string, exclude?: string, appName?: string, snapId?: string, hideApps?: boolean | string | string[], hideChevrons?: boolean, sides?: 'all' | 'disabled' | 'none', pasteFirst?: boolean, appsLimit?: number | 'auto' | 'none', appsMore?: string, manualPairing?: boolean, compact?: boolean, relayTimeout?: number, suggestRelays?: boolean, relayMonitors?: string | string[], monitorPubkeys?: string | string[], monitorMaxAge?: string, relays?: string | string[], namespace?: string, hideFooter?: boolean, motion?: 'auto' | 'none' | 'full', animations?: import('@sigport/elements').Animations, strings?: Record<string, string>, bare?: boolean, onsignin?: (account: import('applesauce-accounts').IAccount) => void, onsignout?: () => void }} */
  let { sigport, theme = 'auto', include, exclude, appName, snapId, hideApps = false, hideChevrons = false, sides, pasteFirst = false, appsLimit, appsMore, manualPairing = false, compact = false, relayTimeout, suggestRelays = false, relayMonitors, monitorPubkeys, monitorMaxAge, relays, namespace, hideFooter = false, motion, animations, strings, bare = false, onsignin, onsignout } = $props();

  /** @type {HTMLElement & { sigport?: unknown, strings?: unknown, animations?: unknown } | undefined} */
  let element = $state();

  onMount(() => {
    void import('@sigport/elements/define');
  });

  $effect(() => {
    if (!element) return;
    if (sigport) element.sigport = sigport;
    if (strings) element.strings = strings;
    element.animations = animations;
  });
</script>

<sigport-signin
  bind:this={element}
  {theme}
  {include}
  {exclude}
  app-name={appName}
  snap-id={snapId}
  hide-apps={hideApps === true ? '' : Array.isArray(hideApps) ? hideApps.join(',') : hideApps || undefined}
  hide-chevrons={hideChevrons ? '' : undefined}
  {sides}
  paste-first={pasteFirst ? '' : undefined}
  apps-limit={appsLimit}
  apps-more={appsMore}
  manual-pairing={manualPairing ? '' : undefined}
  compact={compact ? '' : undefined}
  relay-timeout={relayTimeout}
  suggest-relays={suggestRelays ? '' : undefined}
  relay-monitors={Array.isArray(relayMonitors) ? relayMonitors.join(',') : relayMonitors}
  monitor-pubkeys={Array.isArray(monitorPubkeys) ? monitorPubkeys.join(',') : monitorPubkeys}
  monitor-max-age={monitorMaxAge}
  relays={Array.isArray(relays) ? relays.join(',') : relays}
  {namespace}
  hide-footer={hideFooter ? '' : undefined}
  {motion}
  bare={bare ? '' : undefined}
  onsigport-signin={(event) => onsignin?.(event.detail.account)}
  onsigport-signout={() => onsignout?.()}
></sigport-signin>
