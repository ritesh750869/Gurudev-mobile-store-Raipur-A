import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

const rootDir = import.meta.dirname;

export default defineConfig(({ command }) => {
  const isBuild = command === 'build';

  return {
    define: isBuild
      ? {
          'process.env.NODE_ENV': JSON.stringify('production'),
        }
      : undefined,
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
      // Inlines the compiled Tailwind CSS directly into dist/index.html so
      // initial mobile FCP/LCP has zero render-blocking external CSS requests.
      {
        name: 'inline-critical-css',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const indexHtmlPath = path.resolve(distDir, 'index.html');
          if (!fs.existsSync(indexHtmlPath)) return;

          let html = fs.readFileSync(indexHtmlPath, 'utf8');
          const cssLinkRegex =
            /<link\s+rel="stylesheet"[^>]*href="(\/assets\/[^"]+\.css)"[^>]*>/g;
          let replacedAny = false;

          html = html.replace(cssLinkRegex, (match, hrefPath: string) => {
            const cssFilePath = path.resolve(
              distDir,
              hrefPath.replace(/^\/+/, '')
            );
            if (!fs.existsSync(cssFilePath)) return match;
            const cssContent = fs.readFileSync(cssFilePath, 'utf8');
            replacedAny = true;
            return `<style>${cssContent}</style>`;
          });

          if (replacedAny) {
            fs.writeFileSync(indexHtmlPath, html, 'utf8');
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    build: {
      target: 'es2020',
      cssCodeSplit: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (
              id.includes('/react/') ||
              id.includes('/react-dom/') ||
              id.includes('/scheduler/')
            ) {
              return 'vendor-react';
            }
            if (
              id.includes('@firebase/firestore') ||
              id.includes('firebase/firestore')
            ) {
              return 'vendor-firestore';
            }
            if (
              id.includes('@firebase/auth') ||
              id.includes('firebase/auth')
            ) {
              return 'vendor-auth';
            }
            if (id.includes('@firebase/') || id.includes('/firebase/')) {
              return 'vendor-firebase';
            }
            if (id.includes('lucide-react')) {
              return 'vendor-icons';
            }
            return undefined;
          },
        },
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
