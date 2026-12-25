import { loadEnv } from 'vite'

const { PORT = 3000 } = loadEnv('development', '../backend', 'PORT')
export default {
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:' + PORT,
      '/ws': { target: 'ws://127.0.0.1:' + PORT, ws: true }
    }
  }
}
