import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://sigport.dev',
  trailingSlash: 'ignore',
  build: { inlineStylesheets: 'always' },
});
