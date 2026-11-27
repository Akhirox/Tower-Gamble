import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: { open: false },
  // Three.js alone is ~550 kB minified; that is expected for this project.
  build: { chunkSizeWarningLimit: 800 },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
