import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const appPkg = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, '../apps/desktop/package.json'), 'utf8')
);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __QUESTA_VERSION__: JSON.stringify(appPkg.version),
  },
  clearScreen: false,
  server: { port: 1421, strictPort: true },
  build: {
    target: ['es2021', 'chrome105'],
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
  },
});
