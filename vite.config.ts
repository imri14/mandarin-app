import { defineConfig } from 'vite';

// A relative base lets the same build work on Netlify and under /repo-name/ on GitHub Pages.
export default defineConfig({ base: './' });
