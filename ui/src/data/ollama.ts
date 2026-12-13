// Cliente mínimo de Ollama vía el proxy de Vite (/ollama → OLLAMA_URL, ver vite.config.ts).

export const OLLAMA_MODEL: string = import.meta.env.VITE_OLLAMA_MODEL || 'qwen3.5:2b'

export type OllamaMsg = { role: 'system' | 'user' | 'assistant'; content: string; images?: string[] }

export type StreamResult = { text: string; ttft_ms: number; total_ms: number }

/**
 * POST /ollama/api/chat con stream: true. Llama onToken con el texto acumulado.
 * Tira error si no hay primer token en `firstTokenMs`, si se pasa de `totalMs`,
 * si la respuesta no es 2xx o si `signal` aborta.
 */
export async function streamChat(
  messages: OllamaMsg[],
  onToken: (text: string) => void,
  { signal, firstTokenMs = 30_000, totalMs = 90_000 }: { signal?: AbortSignal; firstTokenMs?: number; totalMs?: number } = {},
): Promise<StreamResult> {
  const ctrl = new AbortController()
  const abort = () => ctrl.abort()
  signal?.addEventListener('abort', abort)
  const t0 = performance.now()
  let ttft = 0
  let timer = setTimeout(() => ctrl.abort(new Error(`sin primer token en ${firstTokenMs / 1000} s`)), firstTokenMs)
  try {
    const res = await fetch('/ollama/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: OLLAMA_MODEL, messages, stream: true, think: false, keep_alive: '5m', options: { temperature: 0.3 } }),
      signal: ctrl.signal,
    })
    if (!res.ok || !res.body) throw new Error(`ollama HTTP ${res.status}`)
    const reader = res.body.getReader()
    const dec = new TextDecoder()
    let buf = ''
    let text = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buf += dec.decode(value, { stream: true })
      let nl: number
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim()
        buf = buf.slice(nl + 1)
        if (!line) continue
        const chunk = JSON.parse(line) as { message?: { content?: string }; error?: string; done?: boolean }
        if (chunk.error) throw new Error(`ollama: ${chunk.error}`)
        const tok = chunk.message?.content ?? ''
        if (tok) {
          if (!ttft) {
            ttft = performance.now() - t0
            clearTimeout(timer)
            timer = setTimeout(() => ctrl.abort(new Error(`respuesta de más de ${totalMs / 1000} s`)), Math.max(totalMs - ttft, 1))
          }
          text += tok
          onToken(text)
        }
      }
    }
    if (!text.trim()) throw new Error('ollama: respuesta vacía')
    return { text, ttft_ms: Math.round(ttft), total_ms: Math.round(performance.now() - t0) }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

/** SVG (base64) → PNG base64 crudo (sin prefijo data:), que es lo que acepta Ollama. */
export function svgB64ToPngB64(svgB64: string, width = 640): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const h = Math.round((img.naturalHeight / img.naturalWidth) * width) || Math.round(width * 0.75)
      const c = document.createElement('canvas')
      c.width = width
      c.height = h
      const ctx = c.getContext('2d')
      if (!ctx) return reject(new Error('sin canvas 2d'))
      ctx.drawImage(img, 0, 0, width, h)
      resolve(c.toDataURL('image/png').split(',')[1])
    }
    img.onerror = () => reject(new Error('no se pudo rasterizar el SVG'))
    img.src = `data:image/svg+xml;base64,${svgB64}`
  })
}
