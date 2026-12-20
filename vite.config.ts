import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(() => {
  const isSingleFile = process.env.SINGLE_FILE === 'true';
  const rawBase = process.env.VITE_BASE_PATH || '/';
  const basePath = isSingleFile
    ? './'
    : rawBase.endsWith('/')
      ? rawBase
      : `${rawBase}/`;

  return {
    base: basePath,
    plugins: [
      react(),
      tailwindcss(),
      ...(isSingleFile
        ? [
            viteSingleFile(),
            {
              name: 'finalize-standalone-repartia-html',
              apply: 'build' as const,
              closeBundle(error?: Error): void {
                if (error) return;
                const outDir = path.resolve(__dirname, 'dist-standalone');
                const builtIndex = path.join(outDir, 'index.html');
                const standaloneOut = path.join(outDir, 'Repartia.html');
                const publicOut = path.resolve(__dirname, 'public', 'Repartia.html');
                const iconPath = path.resolve(__dirname, 'public', 'icon.svg');

                if (!fs.existsSync(builtIndex)) return;

                let html = fs.readFileSync(builtIndex, 'utf8');
                // Inline favicon as data URI and strip external icon links so Repartia.html has zero external file dependencies
                if (fs.existsSync(iconPath)) {
                  const svgBase64 = fs.readFileSync(iconPath).toString('base64');
                  html = html.replace(
                    /<link[^>]*rel="icon"[^>]*>/i,
                    `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${svgBase64}" />`
                  );
                }
                html = html.replace(/<link[^>]*rel="apple-touch-icon"[^>]*>\s*/gi, '');

                fs.writeFileSync(standaloneOut, html, 'utf8');
                fs.copyFileSync(standaloneOut, publicOut);
              },
            },
          ]
        : [
            VitePWA({
              registerType: 'autoUpdate',
              injectRegister: 'auto',
              includeAssets: [
                'icon.svg',
                'apple-touch-icon.png',
                'pwa-192x192.png',
                'pwa-512x512.png',
                'pwa-maskable-512x512.png',
              ],
              manifest: {
                id: basePath,
                name: 'Répartia — Constitution de classes',
                short_name: 'Répartia',
                description:
                  'Application 100 % locale et conforme RGPD de constitution de classes de collège.',
                theme_color: '#4338ca',
                background_color: '#f8fafc',
                display: 'standalone',
                start_url: basePath,
                scope: basePath,
                lang: 'fr',
                icons: [
                  {
                    src: `${basePath}pwa-192x192.png`,
                    sizes: '192x192',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: `${basePath}pwa-512x512.png`,
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: `${basePath}pwa-maskable-512x512.png`,
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'maskable',
                  },
                ],
              },
              workbox: {
                globPatterns: ['**/*.{js,css,html,ico,png,svg,mjs}'],
                globIgnores: ['**/Repartia.html'],
                maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
              },
              devOptions: {
                enabled: false,
              },
            }),
          ]),
      // Copies src/assets into dist/ so root-relative URLs still resolve in production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error || isSingleFile) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    build: isSingleFile
      ? {
          outDir: 'dist-standalone',
          emptyOutDir: true,
          copyPublicDir: false,
          assetsInlineLimit: 100_000_000,
        }
      : {
          outDir: 'dist',
        },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
