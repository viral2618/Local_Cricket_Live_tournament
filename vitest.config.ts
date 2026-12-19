import path from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    pool: 'forks',
    setupFiles: ['./tests/unit/setup.ts'],
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    css: false,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'packages/web'),
      react: path.resolve(__dirname, 'packages/web/node_modules/react'),
      'react-dom': path.resolve(__dirname, 'packages/web/node_modules/react-dom'),
    },
  },
});
