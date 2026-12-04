// Builds site/public/llms-full.txt: llms.txt followed by every docs page, for agents that want it all in one read.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const pages = [
  'guide/getting-started.md', 'guide/choosing-methods.md',
  'guide/apps.md', 'guide/frameworks.md', 'guide/headless.md', 'guide/customize.md',
  'guide/metamask-snap.md', 'guide/skills.md', 'guide/kernl.md', 'adapters/index.md', 'adapters/writing.md', 'reference/api.md', 'reference/errors.md',
];
const head = readFileSync(join(root, 'site/public/llms.txt'), 'utf8');
const body = pages
  .map((page) => `\n\n---\n\nSource: https://sigport.dev/docs/${page.replace(/\.md$/, '')}\n\n${readFileSync(join(root, 'docs', page), 'utf8').replace(/<Demo[^>]*\/>\n?/g, '')}`)
  .join('');
writeFileSync(join(root, 'site/public/llms-full.txt'), head + body);
console.log('llms-full.txt written');
