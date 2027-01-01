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
    '/how-it-works': '/pacto-app/',
    '/es/how-it-works': '/pacto-app/es/',
    '/blog': '/pacto-app/',
    '/es/blog': '/pacto-app/es/',
    '/logo-contest': '/pacto-app/',
    '/blog/introducing-the-logo-contest': '/pacto-app/',
  },
});
