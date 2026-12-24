import { defineConfig } from 'vite';

// A relative base lets the same build work on Netlify and under /repo-name/ on GitHub Pages.
// The two font files are small enough to go inside the styles, so letters never change while loading.
export default defineConfig({ base: './', build: { assetsInlineLimit: 100_000 } });
