import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'static',
  site: 'https://covenant-gov.github.io',
  base: '/pacto-app',
  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'es'],
    routing: {
      prefixDefaultLocale: false,
    },
  },
  redirects: {
    '/logo-contest': '/pacto-app/blog/',
    '/blog/introducing-the-logo-contest': '/pacto-app/blog/',
  },
});
