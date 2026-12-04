<script>
  import { onMount } from 'svelte';

  /** @type {{ sigport?: import('@sigport/core').Sigport, theme?: 'light' | 'dark' | 'auto', include?: string, exclude?: string, appName?: string, snapId?: string, hideApps?: boolean, appsLimit?: number, appsMore?: string, manualPairing?: boolean, strings?: Record<string, string>, bare?: boolean, onsignin?: (account: import('applesauce-accounts').IAccount) => void, onsignout?: () => void }} */
  let { sigport, theme = 'auto', include, exclude, appName, snapId, hideApps = false, appsLimit, appsMore, manualPairing = false, strings, bare = false, onsignin, onsignout } = $props();

  /** @type {HTMLElement & { sigport?: unknown, strings?: unknown } | undefined} */
  let element = $state();

  onMount(() => {
    void import('@sigport/elements/define');
  });

  $effect(() => {
    if (!element) return;
    if (sigport) element.sigport = sigport;
    if (strings) element.strings = strings;
  });
</script>

<sigport-signin
  bind:this={element}
  {theme}
  {include}
  {exclude}
  app-name={appName}
  snap-id={snapId}
  hide-apps={hideApps ? '' : undefined}
  apps-limit={appsLimit}
  apps-more={appsMore}
  manual-pairing={manualPairing ? '' : undefined}
  bare={bare ? '' : undefined}
  onsigport-signin={(event) => onsignin?.(event.detail.account)}
  onsigport-signout={() => onsignout?.()}
></sigport-signin>
