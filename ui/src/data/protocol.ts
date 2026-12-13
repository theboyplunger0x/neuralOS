// Tipos del contrato coord ⇄ UI (docs/specs.md §5 y §9). No cambiar sin avisar.

export type Envelope<T extends string = string, P = unknown> = {
  v: 1
  type: T
  id: string
  ts: number
  from: string // "node:<id>" | "coord" | "ui"
  to?: string
  thread_id?: string
  payload: P
}

export type MemberKind = 'human' | 'bot' | 'node'
// stale: heartbeat vivo pero sin reportes en 10 s ("sin señal").
export type MemberStatus = 'online' | 'looking' | 'offline' | 'stale'

/** member.update payload */
export type Member = {
  id: string
  name: string
  avatar: string
  kind: MemberKind
  status: MemberStatus
  battery: number | null // 0..1
  model?: string
  detail?: string
  color?: number
  last_seen: number
  last_report?: number | null
}

export type Attachment = { kind: 'image'; b64?: string; url?: string; caption: string; timestamp_ms?:number }

/** chat.message payload */
export type ChatMessage = {
  message_id: string
  thread_id: string
  author_id: string
  text: string
  mentions: string[]
  attachments: Attachment[]
  // pending/error/ttft_ms: extensiones de la UI para streaming y errores visibles.
  // to/watch_id/alert/fallback/report_fresh: orquestación visible (§11).
  meta: { latency_ms?: number; node_task?: string; ttft_ms?: number; pending?: boolean; error?: boolean; to?: string; watch_id?: string; alert?: boolean; fallback?: boolean; report_fresh?: boolean }
}

export type ThreadLabel = 'buscando' | 'encontrado' | 'no encontrado'

/** chat.typing payload */
export type ChatTyping = { thread_id: string; author_id: string; on: boolean }
/** chat.reaction payload */
export type ChatReaction = { message_id: string; emoji: string; author_id: string; removed?: boolean } // removed: extensión (toggle)
/** thread.label payload */
export type ThreadLabelMsg = { thread_id: string; label: ThreadLabel }
/** metrics payload */
export type Metrics = {
  task_id: string
  total_ms: number
  per_node: Record<string, number>
  bytes_out_internet: number
}

/** data/map.json (§7) */
export type PlaceMap = {
  zones: Record<string, string>
  cameras: Record<string, { pos: [number, number]; sees: { zone: string; x: [number, number] }[] }>
}

/** Hilo dentro de ui.snapshot. El spec no fija su forma; ésta es la mínima. */
export type Thread = {
  thread_id: string
  title: string
  label?: ThreadLabel
  created_ts: number
  messages: ChatMessage[]
}

/** Último reporte de detección de un celu (POST /v1/reports del APK, ver docs/android-vision.md). */
export type NodeReport = {
  member_id: string
  device?: string
  timestamp_ms: number
  received_ms?: number
  inference_ms: number
  image_width: number
  image_height: number
  objects: { label: string; confidence: number; box: number[] }[]
}

/** thread.update payload: hilo creado ("Nuevo hilo") o renombrado. title '' = sin título aún. */
export type ThreadMeta = { thread_id: string; title: string; created_ts: number; label?: ThreadLabel }

/** Vigilancia (§11): vive en el coordinador; se dispara una sola vez. */
export type Watch = {
  watch_id: string
  thread_id: string
  label: string // COCO
  label_es: string | null
  node_id: string | null
  created_ts: number
  state: 'active' | 'fired'
  fired_ts: number | null
  fired_by: string | null // member id (camN)
  confidence: number | null
}

/** ui.snapshot payload. reports/reactions/watches: extensiones opcionales del server. */
export type Snapshot = { members: Member[]; threads: Thread[]; map: PlaceMap; reports?: Record<string, NodeReport>; reactions?: ChatReaction[]; watches?: Watch[] }

/** chat.post payload (ui → coord) */
export type ChatPost = { thread_id?: string; text: string }

export type CoordEvent =
  | Envelope<'ui.snapshot', Snapshot>
  | Envelope<'member.update', Member>
  | Envelope<'chat.message', ChatMessage>
  | Envelope<'chat.typing', ChatTyping>
  | Envelope<'chat.reaction', ChatReaction>
  | Envelope<'thread.label', ThreadLabelMsg>
  | Envelope<'metrics', Metrics>
  | Envelope<'node.report', NodeReport>
  | Envelope<'watch.update', Watch>
  | Envelope<'thread.update', ThreadMeta>

/** Aviso local de la UI (no es parte del §9). thread_id '*' = estado de conexión con el coordinador. */
export type UiNotice = Envelope<'ui.notice', { thread_id: string; text: string; online?: boolean }>
export type SourceEvent = CoordEvent | UiNotice

/**
 * Fuente de datos de la UI: CoordSource (WebSocket al coordinador por el proxy /ws).
 */
export interface DataSource {
  connect(onEvent: (e: SourceEvent) => void): () => void
  post(p: ChatPost): void
  /** Alterna una reacción en el coordinador. false = no hay server, que la UI la maneje local. */
  react?(message_id: string, emoji: string): boolean
  createThread?(title?: string): boolean
  renameThread?(thread_id: string, title: string): boolean
  readonly coordinatorUrl: string
}

let seq = 0
export const uid = (p: string) => `${p}_${Date.now().toString(36)}${(seq++).toString(36)}`

export function envelope<T extends SourceEvent['type']>(
  type: T,
  payload: Extract<SourceEvent, { type: T }>['payload'],
  from = 'coord',
  thread_id?: string,
): SourceEvent {
  return { v: 1, type, id: uid('msg'), ts: Date.now(), from, thread_id, payload } as SourceEvent
}
