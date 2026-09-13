import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png'],
      // Disable vite-plugin-pwa's own manifest link injection — we inject it
      // manually in index.html with crossorigin="anonymous" so Chrome fetches
      // the cross-origin dynamic manifest in CORS mode (not opaque no-cors).
      // Without crossorigin, Chrome can't read the JSON → no beforeinstallprompt.
      injectRegister: 'script',
      manifest: false,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
      },
    }),
  ],
  server: { port: 3002 },
});
