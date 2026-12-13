import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
export default defineConfig({
  plugins: [react()],
  // y-monaco uses the legacy deep import; Monaco 0.57 exports the shorter public path.
  resolve: { alias: [{ find: /^monaco-editor\/esm\/vs\//, replacement: fileURLToPath(new URL('./node_modules/monaco-editor/esm/vs/', import.meta.url)) }] },
  server: { host: '127.0.0.1', port: 5173, proxy: {
    '/api': { target: 'http://127.0.0.1:3001', changeOrigin: true },
    '/runner': { target: 'http://127.0.0.1:3001' },
    '/collaboration': { target: 'ws://127.0.0.1:3001', ws: true },
  } },
  build: { chunkSizeWarningLimit: 4000 },
});
