import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.emulator.test.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
  },
})
