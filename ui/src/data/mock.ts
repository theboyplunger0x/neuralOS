import crop2 from '../assets/crop-cam2.svg?raw'
import crop3 from '../assets/crop-cam3.svg?raw'
import {
  envelope, uid,
  type ChatMessage, type ChatPost, type SourceEvent as CoordEvent, type DataSource, type Member, type MemberStatus, type PlaceMap,
} from './protocol'

const b64 = (s: string) => btoa(unescape(encodeURIComponent(s)))
export const CROP_CAM2 = b64(crop2)
export const CROP_CAM3 = b64(crop3)

const now = Date.now()

export const MEMBERS: Member[] = [
  { id: 'fior', name: 'Fior', avatar: '👤', kind: 'human', status: 'online', battery: null, last_seen: now },
  { id: 'neuralos', name: 'neuralos', avatar: '🧠', kind: 'bot', status: 'online', battery: null, last_seen: now },
  { id: 'cam1', name: 'cam1', avatar: '🔵', kind: 'node', status: 'online', battery: 0.71, last_seen: now },
  { id: 'cam2', name: 'cam2', avatar: '🟣', kind: 'node', status: 'online', battery: 0.54, last_seen: now },
  { id: 'cam3', name: 'cam3', avatar: '🟢', kind: 'node', status: 'online', battery: 0.88, last_seen: now },
]

export const MAP: PlaceMap = {
  zones: { A: 'puerta', B: 'mesa izquierda', C: 'escenario', D: 'mesa derecha' },
  cameras: {
    cam1: { pos: [0.1, 0.9], sees: [{ zone: 'A', x: [0.0, 0.5] }, { zone: 'B', x: [0.5, 1.0] }] },
    cam2: { pos: [0.5, 0.9], sees: [{ zone: 'B', x: [0.0, 0.35] }, { zone: 'C', x: [0.35, 1.0] }] },
    cam3: { pos: [0.9, 0.9], sees: [{ zone: 'C', x: [0.0, 0.4] }, { zone: 'D', x: [0.4, 1.0] }] },
  },
}

type Step = { at: number; ev: CoordEvent }

export const msg = (thread_id: string, author_id: string, text: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  message_id: uid('m'),
  thread_id,
  author_id,
  text,
  mentions: [...text.matchAll(/@(\w+)/g)].map((m) => m[1]),
  attachments: [],
  meta: {},
  ...extra,
})

const node = (id: string, status: MemberStatus) => {
  const m = MEMBERS.find((x) => x.id === id)!
  return envelope('member.update', { ...m, status, last_seen: Date.now() }, `node:${id}`)
}

/** Guion del §9. `query` = "mochila verde". found=false → todos declinan. */
export function findFlow(th: string, query: string, found: boolean): Step[] {
  const task = uid('t')
  const s: Step[] = []
  const at = (t: number, ev: CoordEvent) => s.push({ at: t, ev })
  const say = (t: number, m: ChatMessage) => at(t, envelope('chat.message', m, m.author_id === 'neuralos' ? 'coord' : `node:${m.author_id}`, th))
  const typing = (t: number, author_id: string, on: boolean) => at(t, envelope('chat.typing', { thread_id: th, author_id, on }, 'coord', th))

  typing(150, 'neuralos', true)
  at(500, envelope('thread.label', { thread_id: th, label: 'buscando' }, 'coord', th))
  typing(500, 'neuralos', false)
  say(500, msg(th, 'neuralos', `Buscando "${query}" en 3 cámaras…`, { meta: { node_task: task } }))
  for (const c of ['cam1', 'cam2', 'cam3']) at(600, node(c, 'looking'))
  typing(650, 'cam1', true)
  typing(700, 'cam2', true)
  typing(1300, 'cam1', false)
  say(1300, msg(th, 'cam1', 'No veo ninguna mochila. Veo: persona, silla.', { meta: { latency_ms: 280, node_task: task } }))
  at(1350, node('cam1', 'online'))

  if (!found) {
    typing(750, 'cam3', true)
    typing(1700, 'cam2', false)
    say(1700, msg(th, 'cam2', `No veo "${query}". Veo: laptop, taza.`, { meta: { latency_ms: 310, node_task: task } }))
    at(1750, node('cam2', 'online'))
    typing(2100, 'cam3', false)
    say(2100, msg(th, 'cam3', 'No veo nada parecido. Veo: persona.', { meta: { latency_ms: 340, node_task: task } }))
    at(2150, node('cam3', 'online'))
    say(2600, msg(th, 'neuralos', `No lo veo en ninguna cámara. 2,1 s, 0 bytes a internet.`, { meta: { latency_ms: 2100, node_task: task } }))
    at(2650, envelope('thread.label', { thread_id: th, label: 'no encontrado' }, 'coord', th))
    at(2650, envelope('metrics', { task_id: task, total_ms: 2100, per_node: { cam1: 280, cam2: 310, cam3: 340 }, bytes_out_internet: 0 }, 'coord', th))
    return s
  }

  typing(1900, 'cam2', false)
  say(1900, msg(th, 'cam2', 'Veo algo verde con forma de mochila, cortado en mi borde derecho.', {
    attachments: [{ kind: 'image', b64: CROP_CAM2, caption: 'cam2 · backpack 0.62 · edge: right' }],
    meta: { latency_ms: 310, node_task: task },
  }))
  at(1950, node('cam2', 'online'))
  typing(2100, 'neuralos', true)
  typing(2600, 'neuralos', false)
  say(2600, msg(th, 'neuralos', '@cam3 mirá a tu izquierda, zona C (escenario).', { meta: { node_task: task } }))
  typing(2700, 'cam3', true)
  typing(3700, 'cam3', false)
  say(3700, msg(th, 'cam3', 'Confirmado.', {
    attachments: [{ kind: 'image', b64: CROP_CAM3, caption: 'cam3 · backpack 0.91 · verde · zona C' }],
    meta: { latency_ms: 420, node_task: task },
  }))
  at(3750, node('cam3', 'online'))
  const final = msg(th, 'neuralos', 'Está en el escenario, del lado izquierdo de cam3. 2,8 s, 0 bytes a internet.', {
    meta: { latency_ms: 2800, node_task: task },
  })
  say(4300, final)
  at(4500, envelope('chat.reaction', { message_id: final.message_id, emoji: '✅', author_id: 'neuralos' }, 'coord', th))
  at(4500, envelope('thread.label', { thread_id: th, label: 'encontrado' }, 'coord', th))
  at(4500, envelope('metrics', { task_id: task, total_ms: 2800, per_node: { cam1: 280, cam2: 310, cam3: 420 }, bytes_out_internet: 0 }, 'coord', th))
  return s
}

export function parseQuery(text: string): string {
  const m = text.match(/d[oó]nde est[aá]n?\s+(?:el|la|los|las|mi)?\s*([^?¿]+)/i)
  return (m?.[1] ?? text.replace(/@\w+/g, '')).replace(/[?¿.!]/g, '').trim() || 'objeto'
}

export class MockSource implements DataSource {
  readonly coordinatorUrl = 'ws://192.168.43.10:8787/ui'
  protected emit: (e: CoordEvent) => void = () => {}
  protected timers: number[] = []

  connect(onEvent: (e: CoordEvent) => void) {
    this.emit = (e) => {
      this.observe(e)
      onEvent(e)
    }
    this.emit(envelope('ui.snapshot', { members: MEMBERS, threads: [], map: MAP }))
    // Historial: un hilo viejo sin resultado y el flujo completo del §9, aplicados al instante.
    this.seed('¿dónde está la botella azul?', false)
    this.seed('¿dónde está la mochila verde?', true)
    return () => this.disconnect()
  }

  protected disconnect() {
    this.timers.forEach(clearTimeout)
    this.timers = []
  }

  /** Hook para subclases que necesitan ver el estado (historial, miembros). */
  protected observe(_e: CoordEvent) {}

  private seed(q: string, found: boolean) {
    const th = uid('th')
    this.emit(envelope('chat.message', msg(th, 'fior', `@neuralos ${q}`), 'ui', th))
    for (const { ev } of findFlow(th, parseQuery(q), found)) this.emit(ev)
  }

  post({ thread_id, text }: ChatPost) {
    const th = thread_id ?? uid('th')
    this.emit(envelope('chat.message', msg(th, 'fior', text), 'ui', th))
    if (this.shouldRespond(th, text)) this.respond(th, text)
  }

  /** En el canal hace falta @neuralos; las subclases pueden responder siempre dentro de un hilo con el bot. */
  protected shouldRespond(_th: string, text: string) {
    return /@neuralos\b/i.test(text)
  }

  /** Respuesta de @neuralos: acá, el guion del §9. */
  protected respond(th: string, text: string) {
    const q = parseQuery(text)
    for (const { at, ev } of findFlow(th, q, /mochila/i.test(q))) {
      this.timers.push(window.setTimeout(() => this.emit(ev), at))
    }
  }
}
