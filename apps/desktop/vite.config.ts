import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    minify: 'esbuild',
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-firebase', test: /node_modules[\\/]@?firebase/ },
            { name: 'vendor-motion', test: /node_modules[\\/](motion|framer-motion)/ },
            { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|@dnd-kit)/ },
          ],
        },
      },
    },
  },
});
