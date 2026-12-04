import { defineConfig } from 'vitepress';

const base = process.env.DOCS_BASE ?? '/docs/';

export default defineConfig({
  title: 'sigport',
  description: 'Nostr sign-in for any web app: browser extensions, remote signers, passkeys and wallets, behind one adapter interface.',
  base,
  lang: 'en',
  cleanUrls: true,
  lastUpdated: true,
  sitemap: { hostname: 'https://sigport.dev/docs/' },
  head: [
    ['link', { rel: 'icon', href: `${base}favicon.svg`, type: 'image/svg+xml' }],
    ['meta', { name: 'theme-color', content: '#18181b' }],
    ['meta', { property: 'og:title', content: 'sigport docs' }],
    ['meta', { property: 'og:description', content: 'Nostr sign-in for any web app.' }],
  ],
  vue: { template: { compilerOptions: { isCustomElement: (tag) => tag.startsWith('sigport-') } } },
  themeConfig: {
    logo: { src: '/favicon.svg', alt: '' },
    siteTitle: 'sigport',
    nav: [
      { text: 'Guide', link: '/guide/getting-started' },
      { text: 'Adapters', link: '/adapters/' },
      { text: 'Reference', link: '/reference/api' },
      { text: 'Home', link: 'https://sigport.dev/' },
    ],
    sidebar: [
      {
        text: 'Guide',
        items: [
          { text: 'Getting started', link: '/guide/getting-started' },
          { text: 'Choosing sign-in methods', link: '/guide/choosing-methods' },
            { text: 'Apps and pairing', link: '/guide/apps' },
          { text: 'Frameworks', link: '/guide/frameworks' },
          { text: 'Your own UI', link: '/guide/headless' },
          { text: 'Theming and customizing', link: '/guide/customize' },
          { text: 'The MetaMask Snap', link: '/guide/metamask-snap' },
          { text: 'Agent skills', link: '/guide/skills' },
          { text: 'Coming from kernl', link: '/guide/kernl' },
        ],
      },
      {
        text: 'Adapters',
        items: [
          { text: 'Built-in adapters', link: '/adapters/' },
          { text: 'Writing an adapter', link: '/adapters/writing' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'API', link: '/reference/api' },
          { text: 'Errors', link: '/reference/errors' },
        ],
      },
    ],
    socialLinks: [{ icon: 'github', link: 'https://github.com/sigport/sigport' }],
    search: { provider: 'local' },
    editLink: { pattern: 'https://github.com/sigport/sigport/edit/main/docs/:path' },
    footer: { message: 'MIT licensed.', copyright: 'sigport' },
  },
});
