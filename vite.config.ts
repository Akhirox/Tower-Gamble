import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths: the build works at any URL (GitHub Pages serves the game
  // from /<repository-name>/, itch.io from a random folder).
  base: './',
  server: { open: false },
  // Three.js alone is ~550 kB minified; that is expected for this project.
  build: { chunkSizeWarningLimit: 800 },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Full simulated runs are slow on shared CI machines (GitHub Actions).
    testTimeout: 60_000,
  },
});
