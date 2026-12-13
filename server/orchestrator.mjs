// Lógica pura de orquestación (sin red ni DB, testeable): intención del mensaje y matching de reportes.

export const COCO = new Set(['person', 'bicycle', 'car', 'motorcycle', 'airplane', 'bus', 'train', 'truck', 'boat', 'traffic light', 'fire hydrant', 'stop sign', 'parking meter', 'bench', 'bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe', 'backpack', 'umbrella', 'handbag', 'tie', 'suitcase', 'frisbee', 'skis', 'snowboard', 'sports ball', 'kite', 'baseball bat', 'baseball glove', 'skateboard', 'surfboard', 'tennis racket', 'bottle', 'wine glass', 'cup', 'fork', 'knife', 'spoon', 'bowl', 'banana', 'apple', 'sandwich', 'orange', 'broccoli', 'carrot', 'hot dog', 'pizza', 'donut', 'cake', 'chair', 'couch', 'potted plant', 'bed', 'dining table', 'toilet', 'tv', 'laptop', 'mouse', 'remote', 'keyboard', 'cell phone', 'microwave', 'oven', 'toaster', 'sink', 'refrigerator', 'book', 'clock', 'vase', 'scissors', 'teddy bear', 'hair drier', 'toothbrush'])

/** español (sin tildes, singular) → COCO. Respaldo y validación del parser de Ollama. */
export const ES_COCO = {
  persona: 'person', alguien: 'person', gente: 'person', hombre: 'person', mujer: 'person', chico: 'person', chica: 'person', nene: 'person', nena: 'person', intruso: 'person',
  mochila: 'backpack', bolso: 'handbag', cartera: 'handbag', valija: 'suitcase', maleta: 'suitcase', paraguas: 'umbrella', corbata: 'tie',
  celular: 'cell phone', telefono: 'cell phone', movil: 'cell phone', cel: 'cell phone', iphone: 'cell phone',
  taza: 'cup', vaso: 'cup', copa: 'wine glass', botella: 'bottle', bowl: 'bowl', cuenco: 'bowl', tenedor: 'fork', cuchillo: 'knife', cuchara: 'spoon',
  silla: 'chair', sillon: 'couch', sofa: 'couch', mesa: 'dining table', cama: 'bed', planta: 'potted plant', maceta: 'potted plant', inodoro: 'toilet',
  tele: 'tv', televisor: 'tv', television: 'tv', monitor: 'tv', pantalla: 'tv', notebook: 'laptop', laptop: 'laptop', computadora: 'laptop', compu: 'laptop',
  mouse: 'mouse', raton: 'mouse', control: 'remote', teclado: 'keyboard', libro: 'book', reloj: 'clock', florero: 'vase', tijera: 'scissors', peluche: 'teddy bear',
  perro: 'dog', gato: 'cat', pajaro: 'bird', bici: 'bicycle', bicicleta: 'bicycle', auto: 'car', coche: 'car', moto: 'motorcycle', pelota: 'sports ball',
  banana: 'banana', manzana: 'apple', naranja: 'orange', pizza: 'pizza', torta: 'cake', dona: 'donut', sandwich: 'sandwich', heladera: 'refrigerator', microondas: 'microwave',
}
/** COCO → español para los mensajes al usuario. */
export const COCO_ES = { person: 'una persona', backpack: 'una mochila', handbag: 'un bolso', suitcase: 'una valija', umbrella: 'un paraguas', 'cell phone': 'un celular', cup: 'una taza', 'wine glass': 'una copa', bottle: 'una botella', chair: 'una silla', couch: 'un sillón', 'dining table': 'una mesa', laptop: 'una notebook', tv: 'una pantalla', book: 'un libro', dog: 'un perro', cat: 'un gato', keyboard: 'un teclado', mouse: 'un mouse', clock: 'un reloj', 'potted plant': 'una planta', scissors: 'una tijera', 'teddy bear': 'un peluche', remote: 'un control remoto', bicycle: 'una bici', car: 'un auto' }
export const labelEs = (l) => COCO_ES[l] ?? l

const norm = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/@\w+/g, ' ')
const singular = (w) => (w.endsWith('es') && ES_COCO[w.slice(0, -2)] ? w.slice(0, -2) : w.endsWith('s') && ES_COCO[w.slice(0, -1)] ? w.slice(0, -1) : w)

/** Primera etiqueta COCO mencionada en el texto (español o inglés). */
export function dictLabel(text) {
  const t = norm(text)
  for (const l of COCO) if (l.includes(' ') && t.includes(l)) return l // "cell phone"
  for (const w of t.split(/[^a-z0-9ñ]+/)) {
    if (!w) continue
    const s = singular(w)
    if (ES_COCO[s]) return ES_COCO[s]
    if (COCO.has(w)) return w
  }
  return null
}

const WATCH_RE = /\b(avisa(me)?|avisame|alerta(me)?|alertame|vigila|vigilá|vigilen|chequea si aparece|notifica(me)?)\b|\bcuando (veas|aparezca|haya|entre|pase|detectes)\b|\bsi (ves|aparece|entra|detectas)\b/
const ASK_RE = /\b(que|qué) (ves|ven|hay|se ve|estas viendo|detectas)\b|\bhay (alguien|algo|gente|una?|alguna?|algun)\b|\b(ves|ven) (algo|alguien|a alguien|una?|algun)\b|\bque esta pasando\b|\bestado de las camaras\b/

const SEARCH_RE = /\b(busco|buscando|buscar|busca|buscame|donde (esta|estan|quedo|quedaron|deje|puse)|perdi|no encuentro|encontra(me|s)?|ubica(me)?)\b/

// Explicit programming requests must not become camera commands because their examples
// contain COCO labels or quoted surveillance instructions.
export function isCodeRequest(text) {
  return /\b(write|create|implement|generate|debug|refactor|test|explain|review|fix)\b[^.!?\n]{0,100}\b(python|javascript|typescript|function|code|script|program|unit tests?)\b|\b(escrib[ií]|escribe|cre[aá]|implement[aá]|gener[aá]|correg[ií]|explic[aá]|revis[aá])\b[^.!?\n]{0,100}\b(c[oó]digo|funci[oó]n|script|programa|tests?|python|javascript|typescript)\b/i.test(norm(text))
}

/**
 * Parser sin Ollama: regex + diccionario. Se aplica ANTES que Ollama. Con algún nodo conectado, un mensaje
 * que nombra un objeto COCO nunca es chat puro: es ask (preguntar al nodo; si no está a la vista, vigilancia).
 */
export function fallbackIntent(text, { hasNodes = false } = {}) {
  if (isCodeRequest(text)) return { intent: 'chat', label: null, source: 'dict' }
  const t = norm(text)
  const label = dictLabel(text)
  if (WATCH_RE.test(t) && label) return { intent: 'watch', label, source: 'dict' }
  if (SEARCH_RE.test(t) || ASK_RE.test(t)) return { intent: 'ask', label, source: 'dict' }
  if (label && hasNodes) return { intent: 'ask', label, source: 'dict' }
  return { intent: 'chat', label, source: 'dict' }
}

export const INTENT_PROMPT = `Clasificá el mensaje del usuario para un sistema de cámaras con detector COCO.
Respondé SOLO JSON: {"intent":"watch|ask|chat","label":"<etiqueta COCO en inglés o null>"}
- watch: pide que le avisen cuando aparezca algo ("avisame cuando veas una mochila").
- ask: pregunta qué ven las cámaras ahora ("¿qué ves?", "¿hay alguien?").
- chat: cualquier otra cosa.
label: el objeto en inglés COCO (person, backpack, cell phone, cup, bottle, laptop, chair, ...). "alguien" = person.`

/**
 * Intención: primero el diccionario (si decide watch/ask, no se llama a Ollama). Ollama solo para lo ambiguo
 * (`llm(text) → string JSON`), validado contra COCO; si falla, tarda más de `timeoutMs` o devuelve basura → diccionario.
 */
export async function parseIntent(text, llm, timeoutMs = 5000, { hasNodes = false } = {}) {
  const fb = fallbackIntent(text, { hasNodes })
  if (isCodeRequest(text) || fb.intent !== 'chat' || !llm) return fb
  let raw
  try {
    raw = await Promise.race([llm(text), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeoutMs))])
  } catch {
    return fb
  }
  let j
  try {
    j = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    return fb
  }
  if (!j || !['watch', 'ask', 'chat'].includes(j.intent)) return fb
  let label = typeof j.label === 'string' ? j.label.toLowerCase().trim() : null
  if (label && !COCO.has(label)) label = dictLabel(label) // ej. "mochila" o "phone"
  if (fb.label) label = fb.label
  let intent = j.intent
  if (intent === 'watch' && !label) intent = 'chat'
  if (intent === 'chat' && label && hasNodes) intent = 'ask'
  return { intent, label: label || null, source: 'ollama' }
}

/** ¿El último reporte (fresco) muestra el label con confianza suficiente? */
export function visibleIn(r, label, nowMs, freshMs = 10_000) {
  if (!r || nowMs - (r.received_ms ?? r.timestamp_ms) > freshMs) return null
  const hits = r.objects.filter((o) => o.label === label && o.confidence >= MIN_CONF)
  return hits.length ? Math.max(...hits.map((o) => o.confidence)) : null
}

export const MIN_CONF = 0.5
export const CONFIRM_N = 2

/**
 * Matching de reportes contra vigilancias activas. Estado en memoria: watch_id|node → racha de reportes
 * consecutivos con el label (≥ MIN_CONF). Dispara al llegar a CONFIRM_N; un reporte sin el label resetea.
 */
export class WatchMatcher {
  constructor() {
    this.streak = new Map()
  }
  /** @returns {{watch, confidence}[]} vigilancias confirmadas por este reporte */
  onReport(node, objects, watches) {
    const fired = []
    for (const w of watches) {
      if (w.state !== 'active' || (w.node_id && w.node_id !== node)) continue
      const key = `${w.watch_id}|${node}`
      const best = Math.max(0, ...objects.filter((o) => o.label === w.label).map((o) => Number(o.confidence) || 0))
      if (best < MIN_CONF) {
        this.streak.delete(key)
        continue
      }
      const n = (this.streak.get(key)?.n ?? 0) + 1
      const conf = Math.max(best, this.streak.get(key)?.conf ?? 0)
      if (n >= CONFIRM_N) {
        this.streak.delete(key)
        fired.push({ watch: w, confidence: conf })
      } else this.streak.set(key, { n, conf })
    }
    return fired
  }
}

/** Texto de un nodo respondiendo "¿qué ves?" a partir de su último reporte. */
export function describeReport(r, nowMs, freshMs = 10_000) {
  if (!r) return { fresh: false, text: 'todavía no mandé ningún reporte.' }
  const age = Math.max(0, Math.round((nowMs - (r.received_ms ?? r.timestamp_ms)) / 1000))
  if (nowMs - (r.received_ms ?? r.timestamp_ms) > freshMs) return { fresh: false, text: `no reporté en los últimos ${freshMs / 1000} s (último hace ${age} s).` }
  const objs = [...r.objects].sort((a, b) => b.confidence - a.confidence).map((o) => `${o.label} (${Math.round(o.confidence * 100)}%)`)
  return { fresh: true, text: `${objs.length ? `veo ${objs.join(', ')}` : 'no veo nada'} · reporte de hace ${age} s.` }
}
