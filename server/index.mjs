// neuralOS coordinador mínimo (docs/specs.md): HTTP del APK (/v1/*), WS /ui (y /ws), WS /node,
// persistencia SQLite (server/data/neuralos.db) y proxy de chat a Ollama con streaming.
import { createServer } from 'node:http'
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { openDb } from './db.mjs'
import { openTaskBoard } from './board.mjs'

const HOST = process.env.HOST || '127.0.0.1'
// 8787 (spec) es de otro proyecto en este host (longtail): neuralOS usa 8797. Público vía Tailscale Funnel → 8797.
const PORT = Number(process.env.PORT || 8797)
const OLLAMA_URL = (process.env.OLLAMA_URL || 'http://100.116.98.70:11434').replace(/\/+$/, '')
const MODEL = process.env.OLLAMA_MODEL || 'qwen3.5:2b'
if (/qwen3\.5:4b/.test(MODEL)) throw new Error('qwen3.5:4b no: la Mac no lo banca. Usá qwen3.5:2b.')
const OFFLINE_MS = 15_000 // heartbeat del APK cada 5 s
const DATA = process.env.NEURAL_DATA_DIR || join(dirname(fileURLToPath(import.meta.url)), 'data')
const db = openDb(join(DATA, 'neuralos.db'))
const taskBoard = openTaskBoard(join(DATA, 'board'))

const AVATARS = Array.from({length:8},(_,index)=>`robot:${index}`)
/** Calibración del lugar (§7). Al UI solo se manda lo de cámaras registradas: vacío hasta que se registre un celu. */
const MAP_CONFIG = {
  zones: { A: 'puerta', B: 'mesa izquierda', C: 'escenario', D: 'mesa derecha' },
  cameras: {
    cam1: { pos: [0.1, 0.9], sees: [{ zone: 'A', x: [0.0, 0.5] }, { zone: 'B', x: [0.5, 1.0] }] },
    cam2: { pos: [0.5, 0.9], sees: [{ zone: 'B', x: [0.0, 0.35] }, { zone: 'C', x: [0.35, 1.0] }] },
    cam3: { pos: [0.9, 0.9], sees: [{ zone: 'C', x: [0.0, 0.4] }, { zone: 'D', x: [0.4, 1.0] }] },
  },
}

/* ───────── estado ───────── */

const now = () => Date.now()
const uid = (p) => `${p}_${randomUUID().slice(0, 12)}`
const env = (type, payload, extra = {}) => ({ v: 1, type, id: uid('msg'), ts: now(), from: 'coord', ...extra, payload })

/** node_id → { name, avatar, slot, device, token, seen, observing, battery }. token/seen/battery solo en memoria:
 * tras reiniciar el server el heartbeat da 401 y el APK se vuelve a registrar (mismo node_id → mismo camN). */
const nodes = new Map(db.nodes().map((r) => [r.node_id, { name: r.name, avatar: r.avatar, slot: r.slot, device: r.device, token: null, seen: 0, observing: false }]))
// Hilo por defecto para hablar con neuralos sin @ (se crea una sola vez).
if (!db.hasThread('th_general')) {
  const ts = Date.now()
  db.saveMessage({ message_id: 'm_general_0', thread_id: 'th_general', author_id: 'neuralos', text: 'Hola, soy neuralos. Preguntame qué ven las cámaras (acá no hace falta @).', mentions: [], attachments: [], meta: {} }, ts)
  db.setTitle('th_general', 'General')
}
const reports = new Map(db.latestReports().map((r) => [r.member_id, r])) // member → último reporte (cache del prompt)

/** Guarda en la DB y en el log de eventos. */
function persist(e) {
  if (e.type === 'chat.message') db.saveMessage(e.payload, e.ts)
  else if (e.type === 'thread.label') db.setLabel(e.payload.thread_id, e.payload.label)
  db.logEvent(e)
}

/* ───────── miembros ───────── */

const HUMAN = { id: 'fior', name: 'Fior', avatar: 'robot:human', kind: 'human', status: 'online', battery: null }
const BOT = { id: 'neuralos', name: 'Neural', avatar: 'robot:coordinator', kind: 'bot', status: 'online', battery: null }

function nodeMember(n) {
  const alive = n.seen && now() - n.seen < OFFLINE_MS
  return { id: n.name, name: n.name, avatar: n.avatar, kind: 'node', status: alive ? (n.observing ? 'looking' : 'online') : 'offline', battery: n.battery ?? null, last_seen: n.seen || 0 }
}

function members() {
  const out = [{ ...HUMAN, last_seen: now() }, { ...BOT, last_seen: now() }]
  // Solo celus registrados (sin placeholders).
  for (const n of [...nodes.values()].sort((a, b) => a.slot - b.slot)) out.push(nodeMember(n))
  return out
}

function registerNode(node_id, device) {
  let n = nodes.get(node_id)
  if (!n) {
    if (nodes.size >= 32) return null
    const slot = Math.max(0, ...[...nodes.values()].map((x) => x.slot)) + 1
    n = { name: `cam${slot}`, avatar: AVATARS[(slot - 1) % AVATARS.length], slot, device, token: null, seen: 0, observing: false }
    nodes.set(node_id, n)
    db.insertNode({ node_id, name: n.name, avatar: n.avatar, slot, device, registered_ts: now() })
    setImmediate(() => broadcast(snapshot())) // el mapa cambia: snapshot completo
  }
  n.device = device
  n.token = randomBytes(32).toString('base64url')
  n.seen = now()
  db.nodeSeen(node_id, device, n.seen, false)
  db.logEvent(env('node.register', { node_id, name: n.name, device }))
  broadcast(env('member.update', nodeMember(n)))
  console.log(`[node] ${n.name} ← ${device} (${node_id})`)
  return n
}

const lastStatus = new Map()
setInterval(() => {
  for (const n of nodes.values()) {
    const m = nodeMember(n)
    if (lastStatus.get(n.name) !== m.status) {
      lastStatus.set(n.name, m.status)
      broadcast(env('member.update', m))
    }
  }
}, 2000)

/* ───────── UI websocket ───────── */

const uiClients = new Set()
function broadcast(e) {
  const s = JSON.stringify(e)
  for (const ws of uiClients) if (ws.readyState === 1) ws.send(s)
}

function placeMap() {
  const names = new Set([...nodes.values()].map((n) => n.name))
  const cameras = Object.fromEntries(Object.entries(MAP_CONFIG.cameras).filter(([c]) => names.has(c)))
  const zones = Object.fromEntries(Object.entries(MAP_CONFIG.zones).filter(([z]) => Object.values(cameras).some((c) => c.sees.some((x) => x.zone === z))))
  return { zones, cameras }
}

function snapshot() {
  return env('ui.snapshot', { members: members(), threads: db.threads(), map: placeMap(), reports: Object.fromEntries(reports), reactions: db.reactions() })
}

function onUiMessage(raw) {
  let e
  try {
    e = JSON.parse(raw)
  } catch {
    return
  }
  if (e?.type === 'chat.react') return onReact(e.payload)
  if (e?.type !== 'chat.post' || typeof e.payload?.text !== 'string') return
  const text = e.payload.text.trim().slice(0, 4000)
  if (!text) return
  const prev = typeof e.payload.thread_id === 'string' && db.hasThread(e.payload.thread_id) ? db.messages(e.payload.thread_id) : null
  const thread_id = prev ? e.payload.thread_id : uid('th')
  const m = { message_id: uid('m'), thread_id, author_id: 'fior', text, mentions: mentions(text), attachments: [], meta: {} }
  const ev = env('chat.message', m, { from: 'ui', thread_id })
  persist(ev)
  broadcast(ev)
  // En el canal hace falta @neuralos; dentro de un hilo con neuralos, responde siempre.
  const withBot = prev && prev.some((x) => x.author_id === 'neuralos' || x.mentions.includes('neuralos'))
  if (/@neuralos\b/i.test(text) || withBot) void reply(thread_id, text).catch(err => {
    console.error('[board] task failed:', err.message)
    broadcast(env('ui.notice', {thread_id, text:'Could not create the task. Try again.'}))
  })
}

/** ui → coord `chat.react` { message_id, emoji }: alterna la reacción de Fior y la persiste. */
function onReact(p) {
  if (typeof p?.message_id !== 'string' || typeof p?.emoji !== 'string' || p.emoji.length > 16 || !db.messageExists(p.message_id)) return
  const on = db.toggleReaction(p.message_id, p.emoji, 'fior', now())
  const ev = env('chat.reaction', { message_id: p.message_id, emoji: p.emoji, author_id: 'fior', ...(on ? {} : { removed: true }) })
  db.logEvent(ev)
  broadcast(ev)
}

const mentions = (t) => [...t.matchAll(/@(\w+)/g)].map((x) => x[1])

/* ───────── Ollama ───────── */

function systemPrompt() {
  const cams = members()
    .filter((m) => m.kind === 'node')
    .map((m) => {
      const r = reports.get(m.name)
      const fresh = r && now() - r.received_ms < 30_000
      const seen = fresh ? [...new Set(r.objects.map((o) => o.label))].slice(0, 6).join(', ') || 'nada' : 'sin datos'
      const zones = (MAP_CONFIG.cameras[m.name]?.sees ?? []).map((s) => MAP_CONFIG.zones[s.zone]).join(' y ')
      return `${m.name}: ${m.status}${zones ? `, cubre ${zones}` : ''}, ve: ${seen}`
    })
    .join('\n') || '(ningún celular registrado todavía)'
  return `Sos neuralos, el bot de neuralOS: celulares viejos como cámaras en una red local sin internet.
Respondé en español rioplatense (voseo), en 1 o 2 oraciones. Usá solo estos datos; si no sabés, decilo.
Cámaras:
${cams}`
}

async function reply(thread_id, request) {
  const task = await taskBoard.start(thread_id, uid('request'), request)
  const msg = { message_id: uid('m'), thread_id, author_id: 'neuralos', text: 'pensando…', mentions: [], attachments: [], meta: { pending: true } }
  broadcast(env('chat.message', msg, { thread_id }))
  const history = db.messages(thread_id).slice(-8).map((m) =>
    m.author_id === 'neuralos' ? { role: 'assistant', content: m.text } : { role: 'user', content: m.text },
  )
  const t0 = now()
  let ttft = 0
  let text = ''
  let lastSent = 0
  const ctrl = new AbortController()
  let timer = setTimeout(() => ctrl.abort(new Error('sin primer token en 45 s')), 45_000)
  try {
    const res = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, stream: true, think: false, keep_alive: -1, options: { temperature: 0.3, num_predict: 200 }, messages: [{ role: 'system', content: systemPrompt() }, ...history] }),
      signal: ctrl.signal,
    })
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const dec = new TextDecoder()
    let buf = ''
    for await (const chunk of res.body) {
      buf += dec.decode(chunk, { stream: true })
      let nl
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim()
        buf = buf.slice(nl + 1)
        if (!line) continue
        const c = JSON.parse(line)
        if (c.error) throw new Error(`Ollama: ${c.error}`)
        const tok = c.message?.content ?? ''
        if (!tok) continue
        if (!ttft) {
          ttft = now() - t0
          clearTimeout(timer)
          timer = setTimeout(() => ctrl.abort(new Error('respuesta de más de 120 s')), 120_000)
        }
        text += tok
        if (now() - lastSent > 60) {
          lastSent = now()
          broadcast(env('chat.message', { ...msg, text, mentions: mentions(text), meta: { pending: true } }, { thread_id }))
        }
      }
    }
    if (!text.trim()) throw new Error('respuesta vacía')
    await task.complete(text.trim())
    const total = now() - t0
    persist(env('chat.message', { ...msg, text: text.trim(), mentions: mentions(text), meta: { latency_ms: total, ttft_ms: ttft } }, { thread_id }))
    broadcast(env('chat.message', { ...msg, text: text.trim(), mentions: mentions(text), meta: { latency_ms: total, ttft_ms: ttft } }, { thread_id }))
    console.log(`[ollama] ${MODEL} ttft=${ttft}ms total=${total}ms`)
  } catch (err) {
    const why = ctrl.signal.aborted ? String(ctrl.signal.reason?.message ?? ctrl.signal.reason) : String(err?.message ?? err)
    await task.fail(why).catch(error => console.error('[board] could not record failure:', error.message))
    console.warn('[ollama] error:', why)
    const ev = env('chat.message', { ...msg, text: `No pude responder: ${why}${text ? `\n\n(parcial) ${text}` : ''}`, meta: { error: true } }, { thread_id })
    persist(ev)
    broadcast(ev)
  } finally {
    clearTimeout(timer)
  }
}

async function warmup() {
  const t0 = now()
  try {
    const res = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, stream: false, think: false, keep_alive: -1, options: { num_predict: 1 }, messages: [{ role: 'user', content: 'hola' }] }),
      signal: AbortSignal.timeout(180_000),
    })
    console.log(`[ollama] warm-up ${MODEL}: HTTP ${res.status} en ${now() - t0} ms`)
  } catch (e) {
    console.warn(`[ollama] warm-up falló (${OLLAMA_URL}):`, e.message)
  }
}

/* ───────── HTTP del APK (contrato de CoordinatorClient / tools/orchestrator.py) ───────── */

function send(res, status, data) {
  const body = JSON.stringify(data)
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) })
  res.end(body)
}

const tokenOk = (n, header) => {
  if (!n?.token) return false
  const a = Buffer.from(header || '')
  const b = Buffer.from('Bearer ' + n.token)
  return a.length === b.length && timingSafeEqual(a, b)
}

const server = createServer((req, res) => {
  const path = (req.url || '').split('?')[0]
  if (req.method === 'GET' && path === '/v1/board/tasks') {
    void taskBoard.list().then(tasks=>send(res,200,{tasks})).catch(()=>send(res,503,{error:'Task board unavailable'}))
    return
  }
  if (req.method === 'GET' && path === '/v1/health') return send(res, 200, { orchestrator: 'Neural', protocol: 1 })
  if (req.method !== 'POST' || !path.startsWith('/v1/')) return send(res, 404, { error: 'Not found' })
  const size = Number(req.headers['content-length'] || 0)
  if (!(size > 0 && size <= 65536)) return send(res, 413, { error: 'Invalid request size' })
  const chunks = []
  req.on('data', (c) => chunks.push(c))
  req.on('end', () => {
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Expected object')
      const { node_id } = body
      if (typeof node_id !== 'string' || node_id.length < 1 || node_id.length > 128) throw new Error('Invalid node ID')
      if (path === '/v1/nodes/register') {
        if (typeof body.name !== 'string' || body.name.length > 200) throw new Error('Invalid name')
        if (JSON.stringify(body.capabilities) !== '["object_detection"]') throw new Error('Unsupported capabilities')
        const n = registerNode(node_id, body.name)
        if (!n) return send(res, 503, { error: 'Node limit reached' })
        return send(res, 200, { node_id, session_token: n.token, orchestrator: 'Neural' })
      }
      const n = nodes.get(node_id)
      if (!tokenOk(n, req.headers.authorization)) return send(res, 401, { error: 'Register first' })
      n.seen = now()
      if (path === '/v1/nodes/heartbeat') {
        n.observing = body.observing === true
        db.heartbeat(node_id, n.seen, n.observing)
        db.nodeSeen(node_id, null, n.seen, n.observing)
        return send(res, 200, { ok: true })
      }
      if (path === '/v1/reports') {
        const { objects } = body
        if (!Array.isArray(objects) || objects.length > 6) throw new Error('Invalid detections')
        const r = {
          member_id: n.name,
          device: n.device,
          timestamp_ms: Number(body.timestamp_ms) || now(),
          received_ms: now(),
          inference_ms: Number(body.inference_ms) || 0,
          image_width: Number(body.image_width) || 0,
          image_height: Number(body.image_height) || 0,
          objects: objects
            .filter((o) => o && typeof o.label === 'string')
            .map((o) => ({ label: o.label.slice(0, 64), confidence: Number(o.confidence) || 0, box: Array.isArray(o.box) ? o.box.slice(0, 4).map(Number) : [] })),
        }
        reports.set(n.name, r)
        db.saveReport(node_id, r)
        broadcast(env('node.report', r, { from: `node:${node_id}` }))
        return send(res, 200, { ok: true })
      }
      send(res, 404, { error: 'Not found' })
    } catch {
      send(res, 400, { error: 'Invalid request' })
    }
  })
})

/* ───────── WebSockets: /ui (/ws) y /node ───────── */

const wssUi = new WebSocketServer({ noServer: true })
const wssNode = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 })
server.on('upgrade', (req, socket, head) => {
  const path = (req.url || '').split('?')[0]
  if (path === '/ui' || path === '/ws') wssUi.handleUpgrade(req, socket, head, (ws) => wssUi.emit('connection', ws))
  else if (path === '/node') wssNode.handleUpgrade(req, socket, head, (ws) => wssNode.emit('connection', ws))
  else socket.destroy()
})

wssUi.on('connection', (ws) => {
  uiClients.add(ws)
  ws.send(JSON.stringify(snapshot()))
  ws.on('message', (d) => onUiMessage(String(d)))
  ws.on('close', () => uiClients.delete(ws))
})

// §6 mínimo: node.hello → coord.welcome; node.status → member.update / detecciones.
wssNode.on('connection', (ws) => {
  let n = null
  ws.on('message', (d) => {
    let e
    try {
      e = JSON.parse(String(d))
    } catch {
      return
    }
    const p = e?.payload ?? {}
    if (e.type === 'node.hello' && typeof p.node_id === 'string') {
      n = registerNode(p.node_id, p.device?.model ?? 'nodo ws')
      if (n) ws.send(JSON.stringify(env('coord.welcome', { name: n.name, avatar: n.avatar, session_id: uid('s'), config: { status_interval_ms: 3000, jpeg_quality: 70, max_crop_px: 640 } })))
    } else if (e.type === 'node.status' && n) {
      n.seen = now()
      n.observing = p.state === 'looking' || p.state === 'busy'
      if (typeof p.battery === 'number') n.battery = p.battery
      if (Array.isArray(p.last_detection)) {
        const r = { member_id: n.name, device: n.device, timestamp_ms: e.ts || now(), received_ms: now(), inference_ms: 0, image_width: 0, image_height: 0, objects: p.last_detection.map((label) => ({ label: String(label), confidence: 1, box: [] })) }
        reports.set(n.name, r)
        broadcast(env('node.report', r))
      }
      broadcast(env('member.update', nodeMember(n)))
    }
  })
  ws.on('close', () => {
    if (n) n.seen = 0
  })
})

server.listen(PORT, HOST, () => {
  console.log(`neuralOS coord en http://${HOST}:${PORT} · ${db.threads().length} hilos · ${db.eventCount()} eventos · ${nodes.size} nodos · ${MODEL} @ ${OLLAMA_URL}`)
  console.log('Prototipo de red confiable: registro sin pairing, HTTP sin cifrar. No exponer a internet.')
  void warmup()
})
