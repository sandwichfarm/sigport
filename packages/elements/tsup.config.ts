import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/define.ts', 'src/auto.ts'],
  format: ['esm'],
  dts: true,
  clean: true,
  splitting: true,
  target: 'es2022',
  external: ['@sigport/core', /^@sigport\/core\//],
});
