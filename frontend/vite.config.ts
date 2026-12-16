import { fileURLToPath } from 'node:url';
import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    // Before React: it writes src/routeTree.gen.ts from the files of src/routes.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // /api goes to the backend: the app calls its own origin, with no CORS and no backend URL.
  server: {
    port: 5290,
    strictPort: true,
    proxy: { '/api': 'http://localhost:5291' },
  },
  preview: {
    port: 5290,
    strictPort: true,
    proxy: { '/api': 'http://localhost:5291' },
  },
});
