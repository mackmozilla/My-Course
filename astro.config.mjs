import { defineConfig } from 'astro/config';

// Project site: https://mackmozilla.github.io/My-Course/
export default defineConfig({
  site: 'https://mackmozilla.github.io',
  base: '/My-Course',
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
});
