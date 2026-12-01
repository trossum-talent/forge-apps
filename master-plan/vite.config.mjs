import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The Custom UI bundle. `npm run build` writes static/plan/build, which the manifest serves.
// `npm run dev -- --mode mock` serves the same screen from sample data, with no Forge bridge.
export default defineConfig({
  root: 'static/plan',
  // Forge serves a Custom UI resource from a nested CDN path, so asset URLs must be relative.
  // With the default base the build emits /assets/... and the page renders blank inside Jira.
  base: './',
  plugins: [react()],
  build: { outDir: 'build', emptyOutDir: true },
  server: { port: 3000 },
});
