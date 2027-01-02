import { defineConfig } from 'astro/config'
import starlight from '@astrojs/starlight'

// GitHub Pages serves the site inside /qualithread/, so links written by hand in the pages start with it too.
export default defineConfig({
  site: 'https://lucas-ce.github.io',
  base: '/qualithread',
  integrations: [
    starlight({
      title: 'Qualithread',
      favicon: '/favicon.svg',
      logo: { src: './src/assets/logo.svg' },
      customCss: ['./src/theme.css'],
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/Lucas-CE/qualithread' }],
      defaultLocale: 'root',
      locales: { root: { label: 'English', lang: 'en' }, es: { label: 'Español', lang: 'es' } },
      sidebar: [
        { slug: 'index' },
        { slug: 'reading' },
        { slug: 'findings' },
        { slug: 'word' },
        { slug: 'privacy' },
        { slug: 'contributing', label: 'Contribute code', translations: { es: 'Aportar código' } },
      ],
    }),
  ],
})
