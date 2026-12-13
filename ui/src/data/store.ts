import { useEffect, useReducer } from 'react'
import type { Watch, NodeReport, ChatReaction, SourceEvent as CoordEvent, DataSource, Member, Metrics, PlaceMap, Thread } from './protocol'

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
  connected: boolean
  watches: Record<string, Watch>
  alerts: Watch[] // vigilancias disparadas en vivo (toasts; no se repiten tras F5)
}

const initial: State = { members: {}, threads: [], map: null, reactions: {}, typing: {}, metrics: {}, seen: [], notices: {}, reports: {}, connected: false, watches: {}, alerts: [] }

function reduce(s: State, e: CoordEvent): State {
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
        watches: Object.fromEntries((e.payload.watches ?? []).map((w) => [w.watch_id, w])),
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
      const same = (x: ChatReaction) => x.emoji === r.emoji && x.author_id === r.author_id
      if (r.removed) return { ...s, reactions: { ...s.reactions, [r.message_id]: cur.filter((x) => !same(x)) } }
      if (cur.some(same)) return s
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
    case 'thread.update': {
      const p = e.payload
      if (!s.threads.some((x) => x.thread_id === p.thread_id)) return { ...s, threads: [...s.threads, { ...p, messages: [] }] }
      return { ...s, threads: s.threads.map((x) => (x.thread_id === p.thread_id ? { ...x, title: p.title, label: p.label ?? x.label } : x)) }
    }
    case 'watch.update': {
      const w = e.payload
      const fired = w.state === 'fired' && s.watches[w.watch_id]?.state !== 'fired'
      return { ...s, watches: { ...s.watches, [w.watch_id]: w }, alerts: fired ? [...s.alerts, w] : s.alerts }
    }
    case 'ui.notice':
      return {
        ...s,
        connected: e.payload.thread_id === '*' && e.payload.online !== undefined ? e.payload.online : s.connected,
        notices: { ...s.notices, [e.payload.thread_id]: e.payload.text },
      }
    default:
      return s
  }
}

export function useCoord(src: DataSource) {
  const [state, dispatch] = useReducer(reduce, initial)
  useEffect(() => src.connect(dispatch), [src])
  return state
}
