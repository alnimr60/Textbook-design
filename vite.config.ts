import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import {defineConfig} from 'vite';

// Build /sw.js from the template and give it a new cache version on each build.
// The service worker deletes caches from older versions when it activates.
function serviceWorkerPlugin() {
  return {
    name: 'pixelhint-service-worker',
    apply: 'build' as 'build',
    enforce: 'post' as const,
    generateBundle() {
      const template = fs.readFileSync(path.resolve(__dirname, 'src/sw.js'), 'utf8');
      const version = String(Date.now());
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template.replaceAll('__SW_VERSION__', version),
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), serviceWorkerPlugin()],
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
