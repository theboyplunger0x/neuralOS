// neuralOS coordinador mínimo (docs/specs.md): HTTP del APK (/v1/*), WS /ui (y /ws), WS /node,
// persistencia SQLite (server/data/neuralos.db) y proxy de chat a Ollama con streaming.
import { createServer } from 'node:http'
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { openModelSettings } from './models.mjs'
import { openReleases } from './releases.mjs'
import { openCaptures } from './captures.mjs'
import { openProfile } from './profile.mjs'
import { openDb } from './db.mjs'
import { openTaskBoard } from './board.mjs'
import { buildHistory, coordinatorPrompt, stateSummary } from './context.mjs'
import { INTENT_PROMPT, isCodeRequest, WatchMatcher, describeReport, labelEs, parseIntent, visibleIn } from './orchestrator.mjs'

const HOST = process.env.HOST || '127.0.0.1'
// 8787 (spec) es de otro proyecto en este host (longtail): neuralOS usa 8797. Público vía Tailscale Funnel → 8797.
const PORT = Number(process.env.PORT || 8797)
const OLLAMA_URL = (process.env.OLLAMA_URL || 'http://100.116.98.70:11434').replace(/\/+$/, '')
let MODEL = process.env.OLLAMA_MODEL || 'qwen3.5:2b'
let activeRequests=0
let warming=false
const OFFLINE_MS = 15_000 // heartbeat del APK cada 5 s
const NO_SIGNAL_MS = 10_000 // reportes ~1/s: 10 s sin reporte = sin señal
const DATA = process.env.NEURAL_DATA_DIR || join(dirname(fileURLToPath(import.meta.url)), 'data')
const db = openDb(process.env.NEURALOS_DB || join(DATA, 'neuralos.db'))
const modelSettings=openModelSettings(process.env.NEURALOS_DB?process.env.NEURALOS_DB+'.model.json':join(DATA,'model.json'),MODEL,OLLAMA_URL)
MODEL=modelSettings.current()
const taskBoard = openTaskBoard(process.env.NEURALOS_DB ? process.env.NEURALOS_DB + '.board' : join(DATA, 'board'))
const profile = openProfile(process.env.NEURALOS_DB ? process.env.NEURALOS_DB+'.profile.json' : join(DATA,'profile.json'))
const modelState = {reachable:false,loaded:false,checkedAt:0}
async function checkModel() {
  try {
    const response=await fetch(`${OLLAMA_URL}/api/ps`,{signal:AbortSignal.timeout(3000)})
    if(!response.ok) throw new Error('Ollama unavailable')
    const data=await response.json()
    modelState.reachable=true
    modelState.loaded=(data.models??[]).some(m=>(m.name??m.model)===MODEL || (m.name??m.model)===MODEL+':latest')
  } catch {modelState.reachable=false;modelState.loaded=false}
  modelState.checkedAt=now()
  broadcast(env('member.update',members().find(m=>m.id==='neuralos')))
}


const releases=openReleases(join(DATA,'releases'))
const captures=openCaptures()
const AVATARS = Array.from({ length: 8 }, (_, index) => `robot:${index}`)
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
const reports = new Map(db.latestReports().map((r) => [r.member_id, r])) // member → último reporte (cache del prompt)

/** Guarda en la DB y en el log de eventos. */
function persist(e) {
  if (e.type === 'chat.message') db.saveMessage(e.payload, e.ts)
  else if (e.type === 'thread.label') db.setLabel(e.payload.thread_id, e.payload.label)
  db.logEvent(e)
}

/* ───────── miembros ───────── */

function nodeMember(n) {
  const alive = n.seen && now() - n.seen < OFFLINE_MS
  // Only an active camera is stale when its reports stop; idle/code nodes remain online.
  const r = reports.get(n.name)
  const lastReport = r?.received_ms ?? 0
  const stale = alive && n.observing && now() - Math.max(lastReport, n.registered_at ?? 0) > NO_SIGNAL_MS
  return { id: n.name, name: n.device || n.name, avatar: n.avatar, kind: 'node', status: !alive ? 'offline' : stale ? 'stale' : n.observing ? 'looking' : 'online', battery: n.battery ?? null, last_seen: n.seen || 0, last_report: lastReport || null }
}

function members() {
  const person=profile.get()
  const out = person ? [{...person,last_seen:now()}] : []
  out.push({id:'neuralos',name:'neural',avatar:'robot:coordinator',kind:'bot',status:modelState.loaded?'online':'offline',battery:null,last_seen:modelState.checkedAt,model:MODEL,detail:warming?'Loading model':modelState.loaded?'Model loaded':modelState.reachable?'Model not loaded':modelState.checkedAt?'Model unavailable':'Checking model'})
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
  n.registered_at = now() // gracia de 10 s antes de marcar 'sin señal'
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
  return env('ui.snapshot', { members: members(), threads: db.threads().filter(t => !(t.thread_id === 'th_general' && t.messages.length === 1 && t.messages[0].message_id === 'm_general_0') && !/^@neuralos Respond(?:é)? solamente: (?:Board local funciona\.|app de escritorio lista\.)$/i.test(t.messages[0]?.text ?? '')), map: placeMap(), reports: Object.fromEntries(reports), reactions: db.reactions(), watches: db.watches() })
}

function onUiMessage(raw) {
  let e
  try {
    e = JSON.parse(raw)
  } catch {
    return
  }
  if (e?.type === 'chat.react') return onReact(e.payload)
  if (e?.type === 'thread.create') return createThread(e.payload)
  if (e?.type === 'thread.rename') return renameThread(e.payload)
  if (e?.type !== 'chat.post' || typeof e.payload?.text !== 'string') return
  const text = e.payload.text.trim().slice(0, 4000)
  if (!text) return
  const prev = typeof e.payload.thread_id === 'string' && db.hasThread(e.payload.thread_id) ? db.messages(e.payload.thread_id) : null
  const thread_id = prev ? e.payload.thread_id : uid('th')
  const m = { message_id: uid('m'), thread_id, author_id: 'local-user', text, mentions: mentions(text), attachments: [], meta: {} }
  const ev = env('chat.message', m, { from: 'ui', thread_id })
  persist(ev)
  broadcast(ev)
  // Título por defecto = lo primero que escribe el usuario (hilos creados con "Nuevo hilo").
  if (prev && !db.thread(thread_id)?.title) {
    db.setTitle(thread_id, text.replace(/@neuralos\s*/i, '').slice(0, 80) || text.slice(0, 80))
    broadcast(env('thread.update', threadMeta(thread_id), { thread_id }))
  }
  // En el canal hace falta @neuralos; en un hilo nuevo o con neuralos, responde siempre.
  const withBot = prev && (prev.length === 0 || prev.some((x) => x.author_id === 'neuralos' || x.mentions.includes('neuralos')))
  if (/@neuralos\b/i.test(text) || withBot) {
    activeRequests++
    void handleBot(thread_id,text).catch(error=>broadcast(env('ui.notice',{thread_id,text:error.message}))).finally(()=>activeRequests--)
  }
}

const threadMeta = (id) => {
  const t = db.thread(id)
  return { thread_id: t.thread_id, title: t.title, created_ts: t.created_ts, ...(t.label ? { label: t.label } : {}) }
}

/** ui → coord `thread.create` { title? }: hilo vacío (título '' = se completa con el primer mensaje). */
function createThread(p) {
  const thread_id = uid('th')
  db.createThread(thread_id, typeof p?.title === 'string' ? p.title.trim().slice(0, 80) : '', now())
  const ev = env('thread.update', threadMeta(thread_id), { thread_id })
  db.logEvent(ev)
  broadcast(ev)
}

/** ui → coord `thread.rename` { thread_id, title } */
function renameThread(p) {
  if (typeof p?.thread_id !== 'string' || typeof p?.title !== 'string' || !db.hasThread(p.thread_id)) return
  const title = p.title.trim().slice(0, 80)
  if (!title) return
  db.setTitle(p.thread_id, title)
  const ev = env('thread.update', threadMeta(p.thread_id), { thread_id: p.thread_id })
  db.logEvent(ev)
  broadcast(ev)
}

/** ui → coord `chat.react` { message_id, emoji }: alterna la reacción de Fior y la persiste. */
function onReact(p) {
  if (typeof p?.message_id !== 'string' || typeof p?.emoji !== 'string' || p.emoji.length > 16 || !db.messageExists(p.message_id)) return
  const on = db.toggleReaction(p.message_id, p.emoji, 'local-user', now())
  const ev = env('chat.reaction', { message_id: p.message_id, emoji: p.emoji, author_id: 'local-user', ...(on ? {} : { removed: true }) })
  db.logEvent(ev)
  broadcast(ev)
}

const mentions = (t) => [...t.matchAll(/@(\w+)/g)].map((x) => x[1])

/* ───────── Ollama ───────── */

/** System prompt por hilo: rol de coordinador + resumen corto del estado (nodos, reportes, vigilancias de ESTE hilo). */
function systemPrompt(thread_id) {
  const zones = Object.fromEntries(Object.entries(MAP_CONFIG.cameras).map(([c, v]) => [c, v.sees.map((x) => MAP_CONFIG.zones[x.zone]).join(' y ')]))
  const nodes = nodeList()
  return coordinatorPrompt(nodes.map((n) => n.name), stateSummary({ nodes, reports: Object.fromEntries(reports), watches: db.watches(), thread_id, now: now(), zones }))
}

/** Respuesta de neuralos con Ollama (streaming). `extra`: contexto extra al system prompt; `fallback`: texto si Ollama falla. */
async function reply(thread_id, { msg = pending(thread_id), extra = '', fallback = null, codeRequest = null } = {}) {
  const names = Object.fromEntries(members().map((m) => [m.id, m.name]))
  const history = codeRequest !== null ? [{ role: 'user', content: codeRequest }] : buildHistory(db.messages(thread_id), { thread_id, names, skip: msg.message_id })
  const instructions = codeRequest !== null ? 'You are neural, a local programming assistant. Fulfill the current coding request completely, including requested tests. Return code only when requested. Do not query cameras, create surveillance alerts, or pretend to execute code or delegate to devices.' : systemPrompt(thread_id)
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
      body: JSON.stringify({ model: MODEL, stream: true, think: false, keep_alive: -1, options: { temperature: 0.3, num_predict: codeRequest !== null ? 1600 : 200 }, messages: [{ role: 'system', content: instructions + extra }, ...history] }),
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
    const total = now() - t0
    persist(env('chat.message', { ...msg, text: text.trim(), mentions: mentions(text), meta: { latency_ms: total, ttft_ms: ttft } }, { thread_id }))
    broadcast(env('chat.message', { ...msg, text: text.trim(), mentions: mentions(text), meta: { latency_ms: total, ttft_ms: ttft } }, { thread_id }))
    Object.assign(harness, { last_ttft_ms: ttft, last_total_ms: total, last_ok_ts: now(), last_error: null })
    console.log(`[ollama] ${MODEL} ttft=${ttft}ms total=${total}ms`)
  } catch (err) {
    const why = ctrl.signal.aborted ? String(ctrl.signal.reason?.message ?? ctrl.signal.reason) : String(err?.message ?? err)
    Object.assign(harness, { last_error: why, last_error_ts: now() })
    console.warn('[ollama] error:', why)
    if (fallback) return say(thread_id, 'neuralos', fallback, { fallback: true }, msg.message_id)
    const ev = env('chat.message', { ...msg, text: `No pude responder: ${why}${text ? `\n\n(parcial) ${text}` : ''}`, meta: { error: true } }, { thread_id })
    persist(ev)
    broadcast(ev)
  } finally {
    clearTimeout(timer)
  }
}

/* ───────── orquestación: vigilancias y preguntas a los nodos (docs/specs.md §11) ───────── */

const matcher = new WatchMatcher()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const nodeName = (id) => members().find((m) => m.id === id)?.name ?? id

function pending(thread_id) {
  const msg = { message_id: uid('m'), thread_id, author_id: 'neuralos', text: 'pensando…', mentions: [], attachments: [], meta: { pending: true } }
  broadcast(env('chat.message', msg, { thread_id }))
  return msg
}

/** Mensaje persistido + en vivo. `message_id` para reemplazar uno existente (ej. el 'pensando…'). */
function say(thread_id, author_id, text, meta = {}, message_id = uid('m'), attachments = []) {
  const ev = env('chat.message', { message_id, thread_id, author_id, text, mentions: mentions(text), attachments, meta }, { thread_id, from: author_id.startsWith('cam') ? `node:${author_id}` : 'coord' })
  persist(ev)
  broadcast(ev)
  return ev.payload
}

function label(thread_id, l) {
  const ev = env('thread.label', { thread_id, label: l }, { thread_id })
  persist(ev)
  broadcast(ev)
}

async function llmIntent(text) {
  const res = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODEL, stream: false, think: false, format: 'json', keep_alive: -1, options: { temperature: 0, num_predict: 40 }, messages: [{ role: 'system', content: INTENT_PROMPT }, { role: 'user', content: text }] }),
    signal: AbortSignal.timeout(5000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()).message?.content ?? ''
}

/** Cada pedido al bot es una tarea del Board local (de Marc): se completa con la última respuesta de neuralOS. */
async function handleBot(thread_id, text) {
  const task = await taskBoard.start(thread_id, uid('request'), text).catch((err) => {
    console.error('[board] no pude crear la tarea:', err.message)
    return null
  })
  try {
    await runBot(thread_id, text)
    const last = db.messages(thread_id).filter((m) => m.author_id === 'neuralos').at(-1)
    if (last?.meta?.error) await task?.fail(last.text)
    else await task?.complete(last?.text ?? 'ok')
  } catch (err) {
    console.error('[bot] error:', err)
    await task?.fail(String(err?.message ?? err)).catch(() => {})
  }
  broadcast(env('board.changed', { thread_id }, { thread_id }))
}

async function runBot(thread_id, text) {
  const msg = pending(thread_id)
  const t0 = now()
  const it = await parseIntent(text, llmIntent, 5000, { hasNodes: nodeList().some((c) => c.status !== 'offline') })
  harness.last_intent = { ...it, ms: now() - t0, ts: now() }
  console.log(`[intent] ${it.intent} ${it.label ?? '-'} (${it.source}, ${now() - t0} ms) ← ${JSON.stringify(text.slice(0, 80))}`)
  db.logEvent(env('intent', { thread_id, text, ...it, ms: now() - t0 }, { thread_id }))
  if (it.intent === 'watch') return createWatch(thread_id, it.label, msg)
  if (it.intent === 'ask') return askNodes(thread_id, text, it.label, msg)
  return reply(thread_id, { msg, codeRequest: isCodeRequest(text) ? text : null })
}

const nodeList = () => members().filter((m) => m.kind === 'node')

/** Crea (o reutiliza) la vigilancia y la muestra en el hilo. `msg`: 'pensando…' a reemplazar; `auto`: vino de una búsqueda. */
async function createWatch(thread_id, lbl, msg = null, { auto = false } = {}) {
  let w = db.watches().find((x) => x.thread_id === thread_id && x.label === lbl && x.state === 'active')
  const isNew = !w
  if (!w) {
    w = db.addWatch({ watch_id: uid('w'), thread_id, label: lbl, label_es: labelEs(lbl), node_id: null, created_ts: now() })
    db.logEvent(env('watch.create', w, { thread_id }))
    broadcast(env('watch.update', w, { thread_id }))
  }
  label(thread_id, 'buscando')
  const cams = nodeList()
  const es = labelEs(lbl)
  if (!cams.length) return say(thread_id, 'neuralos', `No hay cámaras registradas todavía. Dejo activa la vigilancia de '${lbl}' y te aviso cuando una la vea.`, { watch_id: w.watch_id }, msg?.message_id)
  let replace = msg?.message_id
  if (isNew)
    for (const c of cams) {
      say(thread_id, 'neuralos', `vigilá '${lbl}'`, { to: c.id, watch_id: w.watch_id }, replace)
      replace = undefined
      await sleep(350)
      if (c.status === 'offline') say(thread_id, 'neuralos', `${c.name} está offline: la vigilancia queda activa y arranca cuando vuelva a reportar.`, { watch_id: w.watch_id })
      else say(thread_id, c.id, `ok, vigilando ${lbl}`, { to: 'neuralos', watch_id: w.watch_id })
    }
  await sleep(250)
  const txt = auto ? `No veo ${es} ahora. Te aviso acá cuando aparezca.` : isNew ? `Listo: te aviso acá cuando vea ${es} (${lbl}, ≥ 50% en 2 reportes seguidos).` : `Ya estoy vigilando ${es}: te aviso acá cuando aparezca.`
  say(thread_id, 'neuralos', txt, { watch_id: w.watch_id }, replace)
}

async function askNodes(thread_id, question, lbl, msg) {
  const cams = nodeList()
  if (!cams.length) return say(thread_id, 'neuralos', 'No hay cámaras registradas todavía: no tengo a quién preguntarle.', {}, msg.message_id)
  const answers = []
  let first = true
  for (const c of cams) {
    say(thread_id, 'neuralos', '¿qué ves?', { to: c.id }, first ? msg.message_id : undefined)
    first = false
    await sleep(300)
    const report=reports.get(c.id)
    const d = describeReport(report, now())
    say(thread_id,c.id,d.text,{to:'neuralos',report_fresh:d.fresh},undefined,d.fresh?captures.attach(c.id,report,c.name):[])
    answers.push(`${c.name}${c.status === 'offline' ? ' (offline)' : ''}: ${d.text}`)
  }
  if (lbl) {
    // Pregunta por un objeto: respuesta SOLO con reportes reales (sin Ollama); si no está a la vista, vigilancia.
    const hits = cams.map((c) => ({ c, conf: visibleIn(reports.get(c.id), lbl, now()) })).filter((x) => x.conf != null)
    const dead = cams.filter((c) => c.status === 'stale' || c.status === 'offline').map((c) => `${c.name} está ${c.status === 'offline' ? 'offline' : 'sin señal'}`)
    await sleep(250)
    if (hits.length) {
      const where = hits.map((x) => `en la cámara del ${x.c.name} (${Math.round(x.conf * 100)}%)`).join(' y ')
      label(thread_id, 'encontrado')
      return say(thread_id, 'neuralos', `Sí: veo ${labelEs(lbl)} ${where}.`)
    }
    if (dead.length) say(thread_id, 'neuralos', `Ojo: ${dead.join(', ')} (sin reportes en los últimos 10 s), así que no puedo confirmar qué hay ahí.`)
    return createWatch(thread_id, lbl, null, { auto: true })
  }
  const fresh = cams.filter((c) => describeReport(reports.get(c.id), now()).fresh)
  if (!fresh.length) {
    // Nadie reportó en 10 s: no hay nada que resumir, se dice tal cual (sin Ollama, sin inventar).
    const why = cams.map((c) => {
      const r = reports.get(c.id)
      return `${c.name} está ${c.status === 'offline' ? 'offline' : 'sin señal'}${r ? ` (último reporte hace ${Math.round((now() - r.received_ms) / 1000)} s)` : ' (nunca reportó)'}`
    })
    return say(thread_id, 'neuralos', `${why.join('; ')}: no sé qué se ve ahora. Preguntame de nuevo cuando vuelva a reportar.`)
  }
  const seen = [...new Set(cams.flatMap((c) => (reports.get(c.id)?.objects ?? []).map((o) => o.label)).concat(lbl ? [lbl] : []))]
  const glossary = seen.map((l) => `${l} = ${labelEs(l)}`).join(', ')
  const extra = `\n\nRespuestas de las cámaras recién (usá SOLO esto; si una no reportó en 10 s, decilo):\n${answers.join('\n')}${lbl ? `\nEl usuario pregunta por: ${lbl}.` : ''}\nResumí para el usuario en 1 o 2 oraciones, en castellano, sin palabras en inglés${glossary ? ` (${glossary})` : ''}.`
  await reply(thread_id, { extra, fallback: answers.join('\n') })
}

/** Reporte del APK → matching contra vigilancias activas. */
function checkWatches(memberId, objects) {
  const active = db.watches().filter((w) => w.state === 'active')
  if (!active.length) return
  for (const { watch, confidence } of matcher.onReport(memberId, objects, active)) {
    const w = db.fireWatch(watch.watch_id, now(), memberId, confidence)
    if (!w) continue
    const pct = Math.round(confidence * 100)
    const cam = nodeName(memberId)
    db.logEvent(env('watch.fired', w, { thread_id: w.thread_id }))
    say(w.thread_id,memberId,`vi ${w.label} (${pct}%)`,{to:'neuralos',watch_id:w.watch_id},undefined,captures.attach(memberId,reports.get(memberId),cam))
    say(w.thread_id, 'neuralos', `🔔 Vi ${labelEs(w.label)} en la cámara del ${cam} (${pct}%).`, { alert: true, watch_id: w.watch_id })
    label(w.thread_id, 'encontrado')
    broadcast(env('watch.update', w, { thread_id: w.thread_id }))
    console.log(`[watch] ${w.watch_id} ${w.label} disparada por ${cam} (${pct}%)`)
  }
}

/** Estado del harness de IA local para la UI (Overview): modelo, latencias, nodos, vigilancias. */
const harness = { warmup_ms: null, warmup_ok: null, last_ttft_ms: null, last_total_ms: null, last_ok_ts: null, last_error: null, last_error_ts: null, last_intent: null }
function harnessInfo() {
  const ws = db.watches()
  return {
    model: MODEL,
    ollama_url: OLLAMA_URL,
    ...harness,
    nodes: nodeList().map((n) => ({ id: n.id, name: n.name, status: n.status, last_report: n.last_report ?? null, objects: (reports.get(n.id)?.objects ?? []).slice(0, 6) })),
    watches: { active: ws.filter((w) => w.state === 'active').length, fired: ws.filter((w) => w.state === 'fired').length },
    threads: db.threads().length,
    events: db.eventCount(),
  }
}

async function warmup() {
  warming=true
  const requestedModel=MODEL
  const t0 = now()
  try {
    const res = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: requestedModel, stream: false, think: false, keep_alive: -1, options: { num_predict: 1 }, messages: [{ role: 'user', content: 'hola' }] }),
      signal: AbortSignal.timeout(180_000),
    })
    Object.assign(harness, { warmup_ms: now() - t0, warmup_ok: res.ok })
    console.log(`[ollama] warm-up ${MODEL}: HTTP ${res.status} en ${now() - t0} ms`)
  } catch (e) {
    Object.assign(harness, { warmup_ok: false, last_error: e.message, last_error_ts: now() })
    console.warn(`[ollama] warm-up falló (${OLLAMA_URL}):`, e.message)
  } finally {warming=false}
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
  if(req.method==='GET' && ['/v1/updates/channel.json','/v1/updates/neural.apk'].includes(path)) {
    const token=new URL(req.url,'http://localhost').searchParams.get('token')
    if(!token||![...nodes.values()].some(n=>n.token && tokenOk(n,'Bearer '+token)))return send(res,403,{error:'Reconnect to refresh the update source'})
    try {
      const release=releases.current()
      if(path.endsWith('channel.json'))return send(res,200,{version_code:release.version_code,version_name:release.version_name,size:release.size,sha256:release.sha256,url:'/v1/updates/neural.apk?token='+encodeURIComponent(token)})
      return releases.stream(release,res)
    } catch {return send(res,404,{error:'No update published'})}
  }
  if(req.method==='GET' && /^\/v1\/captures\/[a-f0-9-]{36}$/.test(path)) {
    const data=captures.get(path.split('/').at(-1))
    if(!data)return send(res,410,{error:'Capture expired'})
    res.writeHead(200,{'Content-Type':'image/jpeg','Content-Length':data.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
    return res.end(data)
  }
  if (req.method === 'GET' && path === '/v1/board/tasks') {
    void taskBoard.list().then((tasks) => send(res, 200, { tasks })).catch(() => send(res, 503, { error: 'Task board unavailable' }))
    return
  }
  if(req.method==='GET' && path==='/v1/models') {
    void modelSettings.installed().then(models=>send(res,200,{models,selected:MODEL,loading:warming,loaded:modelState.loaded})).catch(error=>send(res,503,{error:error.message,models:[],selected:MODEL}))
    return
  }
  if (req.method === 'GET' && path === '/v1/harness') return send(res, 200, harnessInfo())
  if (req.method === 'GET' && path === '/v1/health') return send(res, 200, { orchestrator: 'Neural', protocol: 1 })
  if (req.method !== 'POST' || !path.startsWith('/v1/')) return send(res, 404, { error: 'Not found' })
  const size = Number(req.headers['content-length'] || 0)
  if (!(size > 0 && size <= 65536)) return send(res, 413, { error: 'Invalid request size' })
  const chunks = []
  req.on('data', (c) => chunks.push(c))
  req.on('end', async () => {
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Expected object')
      if(path==='/v1/models/select') {
        if(activeRequests||warming)return send(res,409,{error:'Wait for the current task or model loading to finish'})
        MODEL=await modelSettings.select(body.model)
        modelState.loaded=false
        Object.assign(harness,{warmup_ok:null,last_error:null,last_error_ts:null,last_ok_ts:null,last_ttft_ms:null,last_total_ms:null})
        void warmup().finally(()=>checkModel())
        broadcast(env('member.update',members().find(m=>m.id==='neuralos')))
        return send(res,200,{selected:MODEL})
      }
      if(path === '/v1/profile') {
        const member=profile.save(body)
        broadcast(snapshot())
        return send(res,200,{member})
      }
      const { node_id } = body
      if (typeof node_id !== 'string' || node_id.length < 1 || node_id.length > 128) throw new Error('Invalid node ID')
      if (path === '/v1/nodes/register') {
        if (typeof body.name !== 'string' || body.name.length > 200) throw new Error('Invalid name')
        if (JSON.stringify(body.capabilities) !== '["object_detection"]') throw new Error('Unsupported capabilities')
        const n = registerNode(node_id, body.name)
        if (!n) return send(res, 503, { error: 'Node limit reached' })
        return send(res, 200, { node_id, session_token: n.token, orchestrator: 'Neural', update_channel:'/v1/updates/channel.json?token='+encodeURIComponent(n.token) })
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
        r.capture_id=captures.receive(n.name,body.capture)
        reports.set(n.name, r)
        db.saveReport(node_id, r)
        broadcast(env('node.report', r, { from: `node:${node_id}` }))
        checkWatches(n.name, r.objects)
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
  void checkModel()
  setInterval(()=>void checkModel(),15000).unref()
  void warmup().finally(()=>checkModel())
})
