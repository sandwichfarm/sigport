import { readdirSync } from 'node:fs';
import { defineConfig } from 'tsup';

const adapters = readdirSync('src/adapters', { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
  .map((entry) => `src/adapters/${entry.name}/index.ts`);

export default defineConfig({
  entry: ['src/index.ts', 'src/all.ts', ...adapters],
  format: ['esm'],
  dts: true,
  clean: true,
  splitting: true,
  treeshake: true,
  target: 'es2022',
});
