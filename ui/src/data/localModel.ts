import { CROP_CAM2, CROP_CAM3, MAP, MEMBERS, MockSource, msg } from './mock'
import { OLLAMA_MODEL, streamChat, svgB64ToPngB64, type OllamaMsg } from './ollama'
import { envelope, type ChatMessage, type Member, type SourceEvent } from './protocol'

/** Detecciones recientes por cámara (mock, como vendrían en node.status.last_detection). */
const DETECTIONS: Record<string, string[]> = {
  cam1: ['person', 'chair'],
  cam2: ['backpack (verde, cortada en el borde derecho, score 0.62)', 'laptop'],
  cam3: ['backpack (verde, completa, zona C, score 0.91)', 'person'],
}

/** Recortes mock que se mandan al modelo, con su descripción para el prompt. */
const FRAMES = [
  { cam: 'cam2', svg: CROP_CAM2, desc: 'recorte de cam2: algo verde con forma de mochila, cortado en su borde derecho' },
  { cam: 'cam3', svg: CROP_CAM3, desc: 'recorte de cam3 (still full-res, zona C): mochila verde completa' },
]

let framesPng: Promise<string[]> | null = null
const loadFrames = () =>
  (framesPng ??= Promise.all(FRAMES.map((f) => svgB64ToPngB64(f.svg))).catch(() => {
    framesPng = null
    return [] as string[]
  }))

/**
 * MockSource + modelo local: cada mensaje con @neuralos va a Ollama (streaming).
 * Si Ollama no responde, avisa en el hilo y corre el guion del §9.
 */
export class LocalModelSource extends MockSource {
  private members = new Map<string, Member>(MEMBERS.map((m) => [m.id, m]))
  private history = new Map<string, ChatMessage[]>()
  private aborts = new Set<AbortController>()

  protected observe(e: SourceEvent) {
    if (e.type === 'member.update') this.members.set(e.payload.id, e.payload)
    if (e.type === 'chat.message') {
      const h = this.history.get(e.payload.thread_id) ?? []
      const i = h.findIndex((x) => x.message_id === e.payload.message_id)
      if (i >= 0) h[i] = e.payload
      else h.push(e.payload)
      this.history.set(e.payload.thread_id, h)
    }
  }

  protected disconnect() {
    super.disconnect()
    this.aborts.forEach((a) => a.abort())
    this.aborts.clear()
  }

  private systemPrompt(): string {
    const members = [...this.members.values()]
      .map((m) => `- ${m.name} (${m.kind === 'node' ? 'cámara' : m.kind === 'bot' ? 'bot' : 'humano'}): ${m.status}${m.battery != null ? `, batería ${Math.round(m.battery * 100)}%` : ''}`)
      .join('\n')
    const zones = Object.entries(MAP.zones).map(([z, n]) => `${z} = ${n}`).join(', ')
    const cams = Object.entries(MAP.cameras)
      .map(([c, v]) => `- ${c} ve: ${v.sees.map((s) => `zona ${s.zone} (${MAP.zones[s.zone]}) en x ${s.x[0]}–${s.x[1]} de su imagen`).join('; ')}`)
      .join('\n')
    const dets = Object.entries(DETECTIONS).map(([c, d]) => `- ${c}: ${d.join(', ')}`).join('\n')
    return [
      'Sos neuralos, el bot coordinador de neuralOS: una red de IA local hecha con celulares viejos como cámaras. Todo corre en la red local, sin internet.',
      'Respondé SIEMPRE en español rioplatense (voseo), corto: 1 a 3 oraciones. Usá solo los datos de abajo y las imágenes adjuntas; si algo no está, decilo. Podés mencionar cámaras con @cam1, @cam2, @cam3.',
      '',
      'Canal: #escena (un solo canal).',
      `Miembros:\n${members}`,
      `Zonas del mapa: ${zones}.`,
      `Cobertura de cámaras:\n${cams}`,
      `Detecciones recientes (on-device):\n${dets}`,
      `Imágenes adjuntas al último mensaje, en orden: ${FRAMES.map((f, i) => `${i + 1}) ${f.desc}`).join('; ')}.`,
    ].join('\n')
  }

  protected shouldRespond(th: string, text: string) {
    const prev = (this.history.get(th) ?? []).slice(0, -1)
    return super.shouldRespond(th, text) || prev.some((m) => m.author_id === 'neuralos' || m.mentions.includes('neuralos'))
  }

  protected respond(th: string, _text: string) {
    void this.respondWithModel(th)
  }

  private async respondWithModel(th: string) {
    const ctrl = new AbortController()
    this.aborts.add(ctrl)
    const reply = msg(th, 'neuralos', 'pensando…', { meta: { pending: true } })
    const hist = (this.history.get(th) ?? []).slice(-8)
    const show = (text: string, meta: ChatMessage['meta']) =>
      this.emit(envelope('chat.message', { ...reply, text, mentions: [...text.matchAll(/@(\w+)/g)].map((m) => m[1]), meta }, 'coord', th))
    show('pensando…', { pending: true })
    let partial = ''
    try {
      const images = await loadFrames()
      const chat: OllamaMsg[] = [{ role: 'system', content: this.systemPrompt() }]
      hist.forEach((m, i) => {
        const last = i === hist.length - 1
        chat.push(
          m.author_id === 'neuralos'
            ? { role: 'assistant', content: m.text }
            : { role: 'user', content: `${this.members.get(m.author_id)?.name ?? m.author_id}: ${m.text}`, ...(last && images.length ? { images } : {}) },
        )
      })
      const res = await streamChat(
        chat,
        (text) => {
          partial = text
          show(text, { pending: true })
        },
        { signal: ctrl.signal },
      )
      show(res.text.trim(), { latency_ms: res.total_ms, ttft_ms: res.ttft_ms })
      console.info(`[neuralOS] ${OLLAMA_MODEL}: ttft ${res.ttft_ms} ms, total ${res.total_ms} ms`)
    } catch (err) {
      if (ctrl.signal.aborted && !this.aborts.has(ctrl)) return // desmontado
      const why = err instanceof Error ? err.message : String(err)
      console.warn('[neuralOS] modelo local no disponible, uso el guion:', err)
      show(`⚠️ No pude usar el modelo local (${why}). Sigo con la demo guionada.${partial ? `\n\n(parcial) ${partial}` : ''}`, { error: true })
      this.emit(envelope('ui.notice', { thread_id: th, text: 'modelo local offline, usando demo' }, 'coord', th))
      super.respond(th, hist.filter((m) => m.author_id === 'fior').at(-1)?.text ?? '')
    } finally {
      this.aborts.delete(ctrl)
    }
  }
}
