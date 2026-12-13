import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
  // Coordinador (server/): 127.0.0.1:8797. El 8787 de este host es de otro proyecto (longtail): no usarlo.
  const coord = env.COORD_URL || 'http://127.0.0.1:8797'
  return {
    plugins: [react()],
    server: {
      host: '0.0.0.0',
      port: 5173,
      proxy: {
        // WS de la UI y contrato HTTP del APK, todo por :5173.
        '/ws': { target: coord.replace(/^http/, 'ws'), ws: true, changeOrigin: true },
        '/v1': { target: coord, changeOrigin: true },
      },
    },
  }
})
