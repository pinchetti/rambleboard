import { defineConfig } from 'vitest/config'

export default defineConfig({
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api': process.env.RB_SERVICE ?? 'http://127.0.0.1:8790',
      '/ws': { target: (process.env.RB_SERVICE ?? 'http://127.0.0.1:8790').replace(/^http/, 'ws'), ws: true },
    },
  },
  test: { globals: true, environment: 'node' },
})
