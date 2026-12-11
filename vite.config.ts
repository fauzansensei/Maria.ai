import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { defineConfig, type Plugin } from 'vite';

dotenv.config();

function nonBlockingCssPlugin(): Plugin {
  return {
    name: 'maria-non-blocking-css',
    enforce: 'post',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        /<link\s+rel="stylesheet"\s+([^>]*href="\/assets\/[^"]+\.css"[^>]*)>/gi,
        (_match, attrs) =>
          `<link rel="preload" as="style" ${attrs} onload="this.onload=null;this.rel='stylesheet'">` +
          `<noscript><link rel="stylesheet" ${attrs}></noscript>`
      );
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), nonBlockingCssPlugin()],
    resolve: {
      dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
      alias: {
        '@': fileURLToPath(new URL('.', import.meta.url)),
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'react-markdown',
        'remark-gfm',
        'lucide-react',
        'dompurify',
        'omggif',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'three',
      ],
    },
    build: {
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (
              id.includes('firebase/firestore') ||
              id.includes('@firebase/firestore') ||
              id.includes('@firebase/webchannel')
            ) {
              return 'vendor-firebase-firestore';
            }
            if (id.includes('/firebase/') || id.includes('@firebase/')) {
              return 'vendor-firebase-auth';
            }
            if (id.includes('/three/') || id.includes('\\three\\')) {
              return 'vendor-three';
            }
            if (
              /node_modules[\\/](react|react-dom|scheduler)([\\/]|$)/.test(id)
            ) {
              return 'vendor-react';
            }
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
