import { useEffect, useReducer } from 'react'
import type { NodeReport, ChatReaction, SourceEvent as CoordEvent, DataSource, Member, Metrics, PlaceMap, Thread } from './protocol'

export type State = {
  members: Record<string, Member>
  threads: Thread[]
  map: PlaceMap | null
  reactions: Record<string, ChatReaction[]> // por message_id
  typing: Record<string, string[]> // thread_id → author_ids
  metrics: Record<string, Metrics> // thread_id → última métrica
  seen: string[] // dedupe de envelope.id (§5)
  notices: Record<string, string> // thread_id → aviso local ('*' = global)
  reports: Record<string, NodeReport> // member id → última detección
}

const initial: State = { members: {}, threads: [], map: null, reactions: {}, typing: {}, metrics: {}, seen: [], notices: {}, reports: {} }

/** Acciones solo de la UI (el §9 no define reacciones ui → coord). */
export type LocalAction = { type: 'local.reaction.toggle'; message_id: string; emoji: string; author_id: string }

function reduce(s: State, e: CoordEvent | LocalAction): State {
  if (e.type === 'local.reaction.toggle') {
    const cur = s.reactions[e.message_id] ?? []
    const mine = cur.some((r) => r.emoji === e.emoji && r.author_id === e.author_id)
    const next = mine
      ? cur.filter((r) => !(r.emoji === e.emoji && r.author_id === e.author_id))
      : [...cur, { message_id: e.message_id, emoji: e.emoji, author_id: e.author_id }]
    return { ...s, reactions: { ...s.reactions, [e.message_id]: next } }
  }
  if (s.seen.includes(e.id)) return s
  s = { ...s, seen: [...s.seen.slice(-499), e.id] }
  switch (e.type) {
    case 'ui.snapshot':
      return {
        ...s,
        members: Object.fromEntries(e.payload.members.map((m) => [m.id, m])),
        threads: e.payload.threads,
        map: e.payload.map,
        reports: e.payload.reports ?? {},
        reactions: (e.payload.reactions ?? []).reduce<Record<string, ChatReaction[]>>((acc, r) => {
          acc[r.message_id] = [...(acc[r.message_id] ?? []), r]
          return acc
        }, {}),
        typing: {},
        metrics: {},
      }
    case 'member.update':
      return { ...s, members: { ...s.members, [e.payload.id]: e.payload } }
    case 'chat.message': {
      const m = e.payload
      const t = s.threads.find((x) => x.thread_id === m.thread_id)
      if (!t) {
        const nt: Thread = { thread_id: m.thread_id, title: m.text, created_ts: e.ts, messages: [m] }
        return { ...s, threads: [...s.threads, nt] }
      }
      // Mismo message_id = actualización (streaming de tokens): se reemplaza.
      const exists = t.messages.some((x) => x.message_id === m.message_id)
      const messages = exists ? t.messages.map((x) => (x.message_id === m.message_id ? m : x)) : [...t.messages, m]
      return { ...s, threads: s.threads.map((x) => (x === t ? { ...x, messages } : x)) }
    }
    case 'chat.typing': {
      const { thread_id, author_id, on } = e.payload
      const cur = (s.typing[thread_id] ?? []).filter((a) => a !== author_id)
      return { ...s, typing: { ...s.typing, [thread_id]: on ? [...cur, author_id] : cur } }
    }
    case 'chat.reaction': {
      const r = e.payload
      const cur = s.reactions[r.message_id] ?? []
      if (cur.some((x) => x.emoji === r.emoji && x.author_id === r.author_id)) return s
      return { ...s, reactions: { ...s.reactions, [r.message_id]: [...cur, r] } }
    }
    case 'thread.label':
      return {
        ...s,
        threads: s.threads.map((x) => (x.thread_id === e.payload.thread_id ? { ...x, label: e.payload.label } : x)),
      }
    case 'metrics':
      return e.thread_id ? { ...s, metrics: { ...s.metrics, [e.thread_id]: e.payload } } : s
    case 'node.report':
      return { ...s, reports: { ...s.reports, [e.payload.member_id]: e.payload } }
    case 'ui.notice':
      return { ...s, notices: { ...s.notices, [e.payload.thread_id]: e.payload.text } }
    default:
      return s
  }
}

export function useCoord(src: DataSource) {
  const [state, dispatch] = useReducer(reduce, initial)
  useEffect(() => src.connect(dispatch), [src])
  return [state, dispatch] as const
}
