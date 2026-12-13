// Armado del contexto por hilo para Ollama (puro, testeable). Recortado para que qwen3.5:2b siga rápido.

export const MAX_MSGS = 20
export const MAX_MSG_CHARS = 280
export const MAX_HISTORY_CHARS = 3500
export const MAX_STATE_CHARS = 900

const clip = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t)

/** Mensajes del hilo → historial de chat. Sin 'pensando…', errores ni el mensaje en curso; solo este hilo. */
export function buildHistory(messages, { thread_id, names = {}, skip = null } = {}) {
  const usable = messages.filter(
    (m) => (!thread_id || m.thread_id === thread_id) && m.message_id !== skip && !m.meta?.pending && !m.meta?.error && m.text.trim() && m.text !== 'pensando…',
  )
  const out = []
  let chars = 0
  for (const m of usable.slice(-MAX_MSGS).reverse()) {
    const who = m.author_id === 'neuralos' ? null : m.author_id === 'fior' ? '' : `${names[m.author_id] ?? m.author_id}${m.meta?.to ? ` → ${names[m.meta.to] ?? m.meta.to}` : ''}: `
    const content = clip((who ?? '') + m.text, MAX_MSG_CHARS)
    if (chars + content.length > MAX_HISTORY_CHARS) break
    chars += content.length
    out.unshift({ role: who === null ? 'assistant' : 'user', content })
  }
  return out
}

/** Resumen corto del estado: nodos, último reporte de cada uno y vigilancias de ESTE hilo. */
export function stateSummary({ nodes = [], reports = {}, watches = [], thread_id, now = Date.now(), zones = {} }) {
  const lines = []
  if (!nodes.length) lines.push('Cámaras: ninguna registrada todavía.')
  for (const n of nodes) {
    const r = reports[n.id]
    let seen = 'sin reportes'
    if (r) {
      const age = Math.round((now - (r.received_ms ?? r.timestamp_ms)) / 1000)
      const objs = [...r.objects].sort((a, b) => b.confidence - a.confidence).slice(0, 4).map((o) => `${o.label} ${Math.round(o.confidence * 100)}%`)
      seen = `${objs.join(', ') || 'nada'} (hace ${age} s${age > 10 ? ', viejo' : ''})`
    }
    lines.push(`- ${n.name} [${n.status}]${zones[n.id] ? ` cubre ${zones[n.id]}` : ''}: ve ${seen}`)
  }
  const ws = watches.filter((w) => w.thread_id === thread_id)
  if (ws.length) {
    lines.push('Vigilancias de este hilo:')
    for (const w of ws.slice(-5)) lines.push(`- ${w.label}: ${w.state === 'fired' ? `disparada por ${nodes.find((n) => n.id === w.fired_by)?.name ?? w.fired_by} (${Math.round((w.confidence ?? 0) * 100)}%)` : 'activa'}`)
  }
  return clip(lines.join('\n'), MAX_STATE_CHARS)
}
