import type { SnapConfig } from '@metamask/snaps-cli';

const config: SnapConfig = {
  input: 'src/index.ts',
  server: { port: 8080 },
  polyfills: { buffer: true },
  manifest: { update: true },
};

export default config;
