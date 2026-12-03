import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://sandwichfarm.github.io',
  base: '/sigport',
  trailingSlash: 'ignore',
  build: { inlineStylesheets: 'always' },
});
