import { defineConfig } from 'astro/config'
import starlight from '@astrojs/starlight'

export default defineConfig({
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
