import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // GitHub Pages serves this project from /JP-Marketing/, not the old
  // /AMANAH-UNILEVEL/ path. Keep local development rooted at /.
  base: process.env.GITHUB_ACTIONS === 'true' ? '/JP-Marketing/' : '/',
});
