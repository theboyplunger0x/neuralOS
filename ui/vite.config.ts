import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
  // Ollama en la Mac. Override: OLLAMA_URL=http://<host>:11434 npm run dev
  const ollama = env.OLLAMA_URL || 'http://100.116.98.70:11434'
  return {
    plugins: [react()],
    server: {
      host: '0.0.0.0',
      port: 5173,
      proxy: {
        '/ollama': { target: ollama, changeOrigin: true, rewrite: (p) => p.replace(/^\/ollama/, '') },
      },
    },
  }
})
