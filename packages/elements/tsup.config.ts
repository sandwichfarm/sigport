import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/define.ts', 'src/auto.ts'],
  format: ['esm'],
  dts: true,
  clean: true,
  // No shared chunks: define.js keeps its own registration code, so bundlers never drop it as side-effect free.
  splitting: false,
  target: 'es2022',
  external: ['@sigport/core', /^@sigport\/core\//],
});
