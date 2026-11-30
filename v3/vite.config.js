import { defineConfig } from 'vite';
import fs from 'node:fs';
import { resolve } from 'node:path';

// <!--@name--> in a page is replaced by partials/name.html
const partials = {
  name: 'partials',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => html.replace(/<!--@([\w-]+)-->/g, (_, n) => fs.readFileSync(resolve(import.meta.dirname, `partials/${n}.html`), 'utf8')),
  },
};

// Links and the reload redirect use the addresses Vercel serves (cleanUrls): ./our-work, ./ for home. `vite` and `vite preview` answer them too.
const cleanUrls = {
  name: 'clean-urls',
  transformIndexHtml: { order: 'pre', handler: (html) => html.replace(/(href="|')\.\/index\.html/g, '$1./').replace(/href="\.\/([\w-]+)\.html/g, 'href="./$1') },
};

export default defineConfig({
  base: './',
  plugins: [partials, cleanUrls],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 700,
    rollupOptions: { input: Object.fromEntries(['index', 'who-we-are', 'what-we-do', 'our-work', 'contact'].map((n) => [n, resolve(import.meta.dirname, n + '.html')])) },
  },
});
