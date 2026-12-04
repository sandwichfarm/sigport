import { createSigport } from '@sigport/core';
import { all, BUILT_IN_IDS, type BuiltInId } from '@sigport/core/all';
import { SigportButton } from './button.js';
import { SigportSignIn } from './signin.js';

const list = (value: string | undefined): string[] | undefined => value?.split(',').map((item) => item.trim()).filter(Boolean);

// Components configured by attributes get every built-in adapter, minus `exclude`, or only `include`.
SigportSignIn.createDefault = (element) => {
  const limit = element.appsLimit !== undefined && !Number.isNaN(element.appsLimit) ? element.appsLimit : undefined;
  // The same apps settings for every adapter that lists apps.
  const apps = {
    ...(element.hideApps ? { apps: false as const } : {}),
    ...(limit !== undefined ? { appsLimit: limit } : {}),
    ...(element.appsMore ? { appsMore: element.appsMore } : {}),
  };
  return createSigport({
    adapters: all({
      ...(element.snapId ? { metamask: { snapId: element.snapId } } : {}),
      extension: apps,
      remote: { ...apps, ...(element.relays ? { relays: list(element.relays)! } : {}), ...(element.manualPairing ? { autoPairing: false } : {}) },
    }),
    ...(element.include ? { include: list(element.include)!.filter((id): id is BuiltInId => (BUILT_IN_IDS as readonly string[]).includes(id)) } : {}),
    ...(element.exclude ? { exclude: list(element.exclude)! } : {}),
    ...(element.appName ? { app: { name: element.appName } } : {}),
    ...(element.namespace ? { namespace: element.namespace } : {}),
  });
};

if (!customElements.get('sigport-signin')) customElements.define('sigport-signin', SigportSignIn);
if (!customElements.get('sigport-button')) customElements.define('sigport-button', SigportButton);

export { SigportButton, SigportSignIn };
