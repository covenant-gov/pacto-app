import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'static',
  site: 'https://covenant-gov.github.io',
  base: '/pacto-app',
  redirects: {
    '/logo-contest': '/pacto-app/blog/',
  },
});
