import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

const target = process.env.BUILD_TARGET;

export default defineConfig(() => {
  if (target === 'popup') {
    return {
      root: resolve(__dirname, 'src/ui'),
      base: './',
      plugins: [react()],
      build: {
        outDir: resolve(__dirname, 'dist'),
        emptyOutDir: false,
        rollupOptions: {
          input: resolve(__dirname, 'src/ui/popup.html'),
          output: {
            entryFileNames: 'popup.js',
            assetFileNames: '[name].[ext]',
          },
        },
      },
      resolve: {
        alias: { '@': resolve(__dirname, 'src') },
      },
    };
  }

  // Background and content scripts — IIFE format
  const isBackground = target === 'background';
  const entry = isBackground
    ? resolve(__dirname, 'src/background/index.ts')
    : resolve(__dirname, 'src/content/metadataExtractor.ts');
  const name = isBackground ? 'background' : 'content';

  return {
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      lib: {
        entry,
        name,
        formats: ['iife'],
        fileName: () => `${name}.js`,
      },
      rollupOptions: {
        output: {
          extend: true,
        },
      },
    },
    resolve: {
      alias: { '@': resolve(__dirname, 'src') },
    },
  };
});
