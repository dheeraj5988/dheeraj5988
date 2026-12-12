// Offline demo build: the whole app + its API (server/ running on SQLite-WebAssembly) in one HTML file.
// Run with `npm run build:demo`; scripts/build-demo.mjs then inlines everything into a single file.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// sql.js' WebAssembly binary, embedded as base64 so the HTML file needs nothing else.
const wasmPlugin = {
  name: 'sqljs-wasm-inline',
  resolveId: (id) => (id === 'virtual:sqljs-wasm' ? '\0sqljs-wasm' : null),
  load(id) {
    if (id !== '\0sqljs-wasm') return null;
    const bin = fs.readFileSync(fileURLToPath(new URL('./node_modules/sql.js/dist/sql-wasm.wasm', import.meta.url)));
    return `export default ${JSON.stringify(bin.toString('base64'))};`;
  },
};

const shim = (f) => fileURLToPath(new URL(`./web/src/demo/shims/${f}`, import.meta.url));

export default defineConfig({
  root: 'web',
  base: './',
  publicDir: false,
  plugins: [react(), wasmPlugin],
  define: { __DEMO__: 'true' },
  resolve: {
    alias: {
      'node:fs': shim('fs.js'),
      'node:path': shim('path.js'),
      'node:crypto': shim('crypto.js'),
      'node:sqlite': shim('sqlite.js'),
      express: shim('express.js'),
    },
  },
  build: {
    outDir: '../dist-demo',
    emptyOutDir: true,
    target: 'es2020',
    cssCodeSplit: false,
    modulePreload: false,
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 5000,
    rollupOptions: { output: { codeSplitting: false } },
  },
});
