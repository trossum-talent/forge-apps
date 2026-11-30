import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// The Custom UI bundle. The source in web/ (index.html, styles.css, app.js) also runs as a standalone preview,
// so the preview and the Forge app never drift apart. `npm run build` writes static/studio/build, which the
// manifest serves.
const here = (p) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here('web'),
  // Forge serves a Custom UI resource from a nested CDN path, so asset URLs must be relative.
  base: './',
  build: {
    outDir: here('static/studio/build'),
    emptyOutDir: true,
    rollupOptions: { input: here('web/index.html') },
  },
  server: { port: 3000 },
});
