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
export type MemberStatus = 'online' | 'looking' | 'offline'

/** member.update payload */
export type Member = {
  id: string
  name: string
  avatar: string
  kind: MemberKind
  status: MemberStatus
  battery: number | null // 0..1
  last_seen: number
}

export type Attachment = { kind: 'image'; b64: string; caption: string }

/** chat.message payload */
export type ChatMessage = {
  message_id: string
  thread_id: string
  author_id: string
  text: string
  mentions: string[]
  attachments: Attachment[]
  meta: { latency_ms?: number; node_task?: string }
}

export type ThreadLabel = 'buscando' | 'encontrado' | 'no encontrado'

/** chat.typing payload */
export type ChatTyping = { thread_id: string; author_id: string; on: boolean }
/** chat.reaction payload */
export type ChatReaction = { message_id: string; emoji: string; author_id: string }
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

/** ui.snapshot payload */
export type Snapshot = { members: Member[]; threads: Thread[]; map: PlaceMap }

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

/** Aviso local de la UI (no es parte del §9): p. ej. "modelo local offline, usando demo". */
export type UiNotice = Envelope<'ui.notice', { thread_id: string; text: string }>
export type SourceEvent = CoordEvent | UiNotice

/**
 * Fuente de datos de la UI. Hoy: MockSource. Mañana: WsSource contra ws://<mac>:8787/ui
 * (abrir socket, JSON.parse de cada frame → onEvent, post → send(chat.post)).
 */
export interface DataSource {
  connect(onEvent: (e: SourceEvent) => void): () => void
  post(p: ChatPost): void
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
