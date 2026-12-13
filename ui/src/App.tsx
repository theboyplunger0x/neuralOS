import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CoordSource } from './data/coordSource'
import type { ChatMessage, Member, Thread, ThreadLabel, Watch } from './data/protocol'
import { useCoord, type State } from './data/store'

const source = new CoordSource()
const ME = 'fior'
const PICKER = ['✅', '👀', '👍', '🔥', '❌']

type Sel = { kind: 'channel' } | { kind: 'thread'; id: string } | { kind: 'member'; id: string }

export default function App() {
  const s = useCoord(source)
  const [sel, setSel] = useState<Sel | null>(null)
  const threads = useMemo(() => [...s.threads].reverse(), [s.threads]) // más nuevo arriba

  // Selección inicial: el hilo más reciente (la demo), o el canal si no hay hilos.
  useEffect(() => {
    if (!sel && threads.length) setSel({ kind: 'thread', id: threads[0].thread_id })
  }, [sel, threads])

  // Al postear en el canal, abrir el hilo nuevo cuando llegue (mock o WS).
  const pendingOpen = useRef<Set<string> | null>(null)
  useEffect(() => {
    const before = pendingOpen.current
    if (!before) return
    const nt = s.threads.find((t) => !before.has(t.thread_id))
    if (nt) {
      pendingOpen.current = null
      setSel({ kind: 'thread', id: nt.thread_id })
    }
  }, [s.threads])

  const post = (text: string, thread_id?: string) => {
    if (!thread_id) pendingOpen.current = new Set(s.threads.map((t) => t.thread_id))
    source.post({ thread_id, text })
  }

  const thread = sel?.kind === 'thread' ? threads.find((t) => t.thread_id === sel.id) : undefined
  const member = sel?.kind === 'member' ? s.members[sel.id] : undefined
  const view = thread ? 'thread' : member ? 'member' : 'channel'

  return (
    <div className="app">
      <Sidebar
        s={s}
        threads={threads}
        sel={sel}
        onSelect={setSel}
        onNewThread={() => {
          pendingOpen.current = new Set(s.threads.map((t) => t.thread_id))
          source.createThread()
        }}
      />
      <main className="main">
        <header className="topbar">
          <div className="crumbs">
            <button className="crumb muted" onClick={() => setSel({ kind: 'channel' })}>
              neuralOS
            </button>
            <span className="slash">/</span>
            <button className="crumb" onClick={() => setSel({ kind: 'channel' })}>
              # escena
            </button>
            {thread && (
              <>
                <span className="slash">/</span>
                <span className="crumb-title">{titleOf(thread)}</span>
              </>
            )}
            {member && (
              <>
                <span className="slash">/</span>
                <span>{member.name}</span>
              </>
            )}
          </div>
          <div className="topbar-right">
            <span className="pill mono" title="IP del coordinador">
              <span className={`dot ${s.connected ? 'online' : 'offline'}`} /> coord {s.connected ? 'conectado' : 'desconectado'}
            </span>
            {s.notices['*'] && (
              <span className="pill mono warn" data-testid="global-notice">
                {s.notices['*']}
              </span>
            )}
            <span className="pill mono">0 B → internet</span>
          </div>
        </header>
        <ErrorBoundary key={view + (thread?.thread_id ?? member?.id ?? '')}>
          {thread ? (
            <ThreadView t={thread} s={s} onSend={(text) => post(text, thread.thread_id)} onMember={(id) => setSel({ kind: 'member', id })} />
          ) : member ? (
            <MemberView m={member} s={s} onThread={(id) => setSel({ kind: 'thread', id })} />
          ) : (
            <ChannelView s={s} threads={threads} onThread={(id) => setSel({ kind: 'thread', id })} onSend={(text) => post(text)} />
          )}
        </ErrorBoundary>
      </main>
      <Toasts s={s} onThread={(id) => setSel({ kind: 'thread', id })} />
    </div>
  )
}

/* ───────────── Error boundary ───────────── */

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error) {
    console.error('[neuralOS UI]', error)
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="crash">
        <div className="crash-title">Algo se rompió en esta vista</div>
        <pre className="mono small">{this.state.error.message}</pre>
        <button className="btn" onClick={() => this.setState({ error: null })}>
          Reintentar
        </button>
      </div>
    )
  }
}

/* ───────────── Sidebar ───────────── */

function Sidebar({ s, threads, sel, onSelect, onNewThread }: { s: State; threads: Thread[]; sel: Sel | null; onSelect: (x: Sel) => void; onNewThread: () => void }) {
  const ms = Object.values(s.members)
  const online = ms.filter((m) => m.status !== 'offline').length
  const is = (k: Sel['kind'], id?: string) => sel?.kind === k && (!id || ('id' in sel && sel.id === id))
  return (
    <aside className="sidebar">
      <div className="brand">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
          <path d="M12 3 22 20H2Z" fill="currentColor" />
        </svg>
        <span>neuralOS</span>
        <span className="badge subtle">Board</span>
      </div>

      <nav className="nav">
        <div className="nav-title">Canales</div>
        <button data-testid="nav-channel" className={`nav-item ${is('channel') ? 'active' : ''}`} onClick={() => onSelect({ kind: 'channel' })}>
          # escena
        </button>
      </nav>

      <nav className="nav">
        <div className="nav-title">
          Chats <span className="muted">{threads.length}</span>
          <button data-testid="new-thread" className="new-thread" disabled={!s.connected} onClick={onNewThread} title="Nuevo hilo">
            + Nuevo hilo
          </button>
        </div>
        {threads.map((t) => {
          const typing = (s.typing[t.thread_id] ?? []).length > 0
          return (
            <button key={t.thread_id} className={`nav-item chat ${is('thread', t.thread_id) ? 'active' : ''}`} onClick={() => onSelect({ kind: 'thread', id: t.thread_id })}>
              <span className={`label-dot ${labelClass(t.label)} ${typing ? 'live' : ''}`} />
              <span className="chat-title">{titleOf(t).replace(/@neuralos\s*/i, '')}</span>
              {Object.values(s.watches).some((w) => w.thread_id === t.thread_id && w.state === 'fired') && (
                <span className="bell" title="vigilancia disparada">
                  🔔
                </span>
              )}
              <span className="muted small mono">{Math.max(t.messages.length - 1, 0)}</span>
            </button>
          )
        })}
        {!threads.length && <div className="nav-empty muted small">Sin chats todavía</div>}
      </nav>

      <nav className="nav" data-testid="watches">
        <div className="nav-title">
          Vigilancias <span className="muted">{Object.values(s.watches).filter((w) => w.state === 'active').length} activas</span>
        </div>
        {Object.values(s.watches)
          .reverse()
          .map((w) => (
            <button key={w.watch_id} className={`nav-item watch ${w.state}`} onClick={() => onSelect({ kind: 'thread', id: w.thread_id })}>
              <span className={`dot ${w.state === 'fired' ? 'fired' : 'looking'}`} />
              <span className="chat-title">
                {w.label} <span className="muted">{w.label_es}</span>
              </span>
              <span className="small mono muted">{w.state === 'fired' ? `🔔 ${s.members[w.fired_by ?? '']?.name ?? w.fired_by} ${Math.round((w.confidence ?? 0) * 100)}%` : 'activa'}</span>
            </button>
          ))}
        {!Object.keys(s.watches).length && <div className="nav-empty muted small">"avisame cuando veas una mochila"</div>}
      </nav>

      <nav className="nav">
        <div className="nav-title">
          Miembros <span className="muted">
            {online}/{ms.length}
          </span>
        </div>
        {ms.map((m) => (
          <button key={m.id} className={`member ${is('member', m.id) ? 'active' : ''}`} onClick={() => onSelect({ kind: 'member', id: m.id })}>
            <Avatar m={m} />
            <span className="member-main">
              <span className="member-name">
                {m.name}
                {m.kind !== 'node' && <span className="badge subtle">{m.kind === 'bot' ? 'bot' : 'humano'}</span>}
              </span>
              <span className={`member-status ${m.status}`}>
                {statusText(m)}
                {s.reports[m.id] && m.status !== 'offline' && m.status !== 'stale' && <span className="dets"> · {labelsOf(s.reports[m.id]) || 'nada'}</span>}
              </span>
            </span>
            {m.battery != null && <Battery v={m.battery} />}
          </button>
        ))}
      </nav>

      {
        <nav className="nav">
          <div className="nav-title">Mapa</div>
          {Object.keys((s.map?.zones ?? {})).length === 0 && <div className="nav-empty muted small">Sin nodos registrados</div>}
          {Object.entries((s.map?.zones ?? {})).map(([z, name]) => (
            <div key={z} className="zone">
              <span className="mono muted">{z}</span>
              <span className="zone-name">{name}</span>
              <span className="zone-cams">
                {camsForZone(s, z).map((c) => (
                  <button key={c} className={`cam-chip mono ${is('member', c) ? 'active' : ''}`} onClick={() => onSelect({ kind: 'member', id: c })}>
                    {s.members[c]?.avatar} {s.members[c]?.name ?? c}
                  </button>
                ))}
              </span>
            </div>
          ))}
        </nav>
      }
      <div className="sidebar-foot mono muted small">Fior · local only</div>
    </aside>
  )
}

const statusText = (m: Member) =>
  m.status === 'looking'
    ? 'mirando…'
    : m.status === 'stale'
      ? `sin señal${m.last_report ? ` · último reporte hace ${Math.max(0, Math.round((Date.now() - m.last_report) / 1000))} s` : ''}`
      : m.status

const titleOf = (t: Thread) => t.title || 'Nuevo hilo'

const labelsOf = (r: State['reports'][string]) => [...new Set(r.objects.map((o) => o.label))].slice(0, 3).join(', ')

const camsForZone = (s: State, z: string) =>
  Object.entries(s.map?.cameras ?? {})
    .filter(([, c]) => c.sees.some((x) => x.zone === z))
    .map(([c]) => c)

/* ───────────── Views ───────────── */

function ChannelView({ s, threads, onThread, onSend }: { s: State; threads: Thread[]; onThread: (id: string) => void; onSend: (t: string) => void }) {
  return (
    <section className="view">
      <div className="scroll">
        <div className="col">
          <div className="view-head">
            <h1># escena</h1>
            <p className="muted">Preguntale a @neuralos y las cámaras del lugar se coordinan para responder. Hotspot local, sin internet.</p>
          </div>
          {threads.map((t) => {
            const root = t.messages[0]
            return (
              <button key={t.thread_id} className="thread-card" onClick={() => onThread(t.thread_id)}>
                <Avatar m={root && s.members[root.author_id]} />
                <span className="thread-card-main">
                  <span className="thread-card-top">
                    <span className="strong">{(root && s.members[root.author_id]?.name) ?? '—'}</span>
                    <span className="muted small mono">{time(t.created_ts)}</span>
                    <Label l={t.label} />
                  </span>
                  <span className="thread-card-text">
                    <Rich text={t.title} />
                  </span>
                  <span className="muted small">{Math.max(t.messages.length - 1, 0)} respuestas</span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <Composer disabled={!s.connected} placeholder="@neuralos ¿qué ves en las cámaras?  (en el canal, mencioná a @neuralos para que responda)" onSend={onSend} />
    </section>
  )
}

function MemberView({ m, s, onThread }: { m: Member; s: State; onThread: (id: string) => void }) {
  const zones = (s.map?.cameras[m.id]?.sees ?? []).map((x) => `${x.zone} · ${s.map?.zones[x.zone] ?? '?'} (x ${x.x[0]}–${x.x[1]})`)
  const msgs = s.threads.flatMap((t) => t.messages.filter((x) => x.author_id === m.id).map((x) => ({ t, x }))).reverse()
  return (
    <section className="view">
      <div className="scroll">
        <div className="col">
          <div className="view-head member-head">
            <Avatar m={m} size={56} />
            <div>
              <h1>{m.name}</h1>
              <p className="muted">
                {m.kind === 'node' ? 'cámara (nodo)' : m.kind === 'bot' ? 'bot coordinador' : 'humano'} · {statusText(m)} · visto {time(m.last_seen)}
              </p>
            </div>
            {m.battery != null && <Battery v={m.battery} />}
          </div>
          {zones.length > 0 && (
            <div className="card">
              <div className="metric-label">Zonas que ve</div>
              {zones.map((z) => (
                <div key={z} className="mono small">
                  {z}
                </div>
              ))}
            </div>
          )}
          {s.reports[m.id] && (
            <div className="card">
              <div className="metric-label">
                Última detección · {s.reports[m.id].device ?? ''} · {s.reports[m.id].inference_ms} ms · {time(s.reports[m.id].timestamp_ms)}
              </div>
              {s.reports[m.id].objects.length === 0 && <div className="mono small muted">nada</div>}
              {s.reports[m.id].objects.map((o, i) => (
                <div key={i} className="mono small">
                  {o.label} {Math.round(o.confidence * 100)}%{' '}
                  <span className="muted">[{o.box.map((v) => Math.round(v)).join(', ')}]</span>
                </div>
              ))}
            </div>
          )}
          <div className="metric-label section">Mensajes recientes</div>
          {msgs.length === 0 && <p className="muted small">Sin mensajes.</p>}
          {msgs.map(({ t, x }) => (
            <button key={x.message_id} className="thread-card" onClick={() => onThread(t.thread_id)}>
              <span className="thread-card-main">
                <span className="thread-card-top muted small">
                  en <Rich text={t.title} />
                </span>
                <span className="thread-card-text">
                  <Rich text={x.text} />
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

function ThreadView({ t, s, onSend, onMember }: { t: Thread; s: State; onSend: (t: string) => void; onMember: (id: string) => void }) {
  const end = useRef<HTMLDivElement>(null)
  const typing = s.typing[t.thread_id] ?? []
  const met = s.metrics[t.thread_id]
  const notice = s.notices[t.thread_id]
  const withBot = t.messages.some((m) => m.author_id === 'neuralos' || m.mentions.includes('neuralos'))
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [t.messages.length, typing.length])
  return (
    <section className="view">
      <header className="thread-head">
        <div className="col thread-head-inner">
          <TitleEdit t={t} />
          <span data-testid="thread-label">
            <Label l={t.label} />
          </span>
        </div>
      </header>
      {met && <MetricsStrip met={met} />}
      <div className="scroll">
        <div className="col">
          <div className="msg-list">
            {t.messages.map((m) => (
              <Message key={m.message_id} m={m} s={s} onMember={onMember} />
            ))}
          </div>
          {notice && (
            <div className="notice mono small" data-testid="notice">
              <span className="dot looking" /> {notice}
            </div>
          )}
          {typing.length > 0 && (
            <div className="typing">
              <span className="typing-dots">
                <i />
                <i />
                <i />
              </span>
              {typingText(typing, s)}
            </div>
          )}
          <div ref={end} />
        </div>
      </div>
      <Composer draftKey={t.thread_id} disabled={!s.connected} placeholder={withBot || t.messages.length === 0 ? 'Escribile a neuralos (acá no hace falta @)…' : '@neuralos … (mencionalo para que responda)'} onSend={onSend} />
    </section>
  )
}

/* ───────────── Pieces ───────────── */

function Avatar({ m, size = 28 }: { m?: Member; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.5 }}>
      {m?.avatar ?? '?'}
      {m && <span className={`dot ${m.status}`} />}
    </span>
  )
}

function Battery({ v }: { v: number }) {
  const pct = Math.round(v * 100)
  return (
    <span className={`battery mono ${pct < 20 ? 'low' : ''}`} title={`batería ${pct}%`}>
      <span className="battery-cell">
        <span style={{ width: `${pct}%` }} />
      </span>
      {pct}%
    </span>
  )
}

const labelClass = (l?: ThreadLabel) => (l ? l.replace(' ', '-') : 'none')

function Label({ l }: { l?: ThreadLabel }) {
  if (!l) return null
  return <span className={`label ${labelClass(l)}`}>{l}</span>
}

const time = (ts: number) => new Date(ts).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })

function typingText(ids: string[], s: State) {
  return ids.map((id) => `${s.members[id]?.name ?? id} ${s.members[id]?.kind === 'node' ? 'está mirando' : 'está pensando'}…`).join(' · ')
}

function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(@\w+)/g).map((p, i) =>
        p.startsWith('@') ? (
          <span key={i} className="mention">
            {p}
          </span>
        ) : (
          p
        ),
      )}
    </>
  )
}

const imgSrc = (b64: string) => `data:${b64.startsWith('PHN2') ? 'image/svg+xml' : 'image/jpeg'};base64,${b64}`

function Message({ m, s, onMember }: { m: ChatMessage; s: State; onMember: (id: string) => void }) {
  const a = s.members[m.author_id]
  const reactions = s.reactions[m.message_id] ?? []
  const [picker, setPicker] = useState(false)
  const emojis = [...new Set(reactions.map((r) => r.emoji))]
  const toggle = (emoji: string) => {
    source.react?.(m.message_id, emoji)
  }
  return (
    <div className={`msg ${m.meta.to ? 'orch' : ''} ${m.meta.alert ? 'alert' : ''}`} data-testid={m.meta.alert ? 'alert-msg' : m.meta.to ? 'orch-msg' : undefined}>
      <button className="avatar-btn" onClick={() => onMember(m.author_id)} aria-label={`Ver ${a?.name ?? m.author_id}`}>
        <Avatar m={a} />
      </button>
      <div className="msg-main">
        <div className="msg-head">
          <button className="name-btn strong" onClick={() => onMember(m.author_id)}>
            {a?.name ?? m.author_id}
          </button>
          {m.meta.to && (
            <>
              <span className="muted">→</span>
              <button className="name-btn" onClick={() => onMember(m.meta.to!)}>
                {s.members[m.meta.to]?.name ?? m.meta.to}
              </button>
            </>
          )}
          {a && a.kind !== 'human' && <span className="badge subtle">{a.kind === 'bot' ? 'bot' : 'nodo'}</span>}
          {m.meta.alert && <span className="badge alert">alerta</span>}
          {m.meta.latency_ms != null && <span className="muted small mono">{m.meta.latency_ms} ms</span>}
        </div>
        <div className={`msg-text ${m.meta.pending && m.text === 'pensando…' ? 'pending' : ''} ${m.meta.error ? 'error' : ''}`}>
          <Rich text={m.text} />
        </div>
        {m.attachments.map((at, i) => (
          <figure key={i} className="attachment">
            <img src={imgSrc(at.b64)} alt={at.caption} />
            <figcaption className="mono small muted">{at.caption}</figcaption>
          </figure>
        ))}
        <div className="reactions">
          {emojis.map((e) => {
            const who = reactions.filter((r) => r.emoji === e)
            const mine = who.some((r) => r.author_id === ME)
            return (
              <button
                key={e}
                className={`reaction ${mine ? 'mine' : ''}`}
                title={who.map((r) => s.members[r.author_id]?.name ?? r.author_id).join(', ')}
                onClick={() => toggle(e)}
              >
                {e} <span className="mono small">{who.length}</span>
              </button>
            )
          })}
          <span className="picker-wrap">
            <button data-testid="add-reaction" className="reaction add" aria-label="Agregar reacción" onClick={() => setPicker((p) => !p)}>
              +☺
            </button>
            {picker && (
              <span className="picker" onMouseLeave={() => setPicker(false)}>
                {PICKER.map((e) => (
                  <button
                    key={e}
                    onClick={() => {
                      if (!reactions.some((r) => r.emoji === e && r.author_id === ME)) toggle(e)
                      setPicker(false)
                    }}
                  >
                    {e}
                  </button>
                ))}
              </span>
            )}
          </span>
        </div>
      </div>
    </div>
  )
}

function MetricsStrip({ met }: { met: NonNullable<State['metrics'][string]> }) {
  const max = Math.max(...Object.values(met.per_node), 1)
  return (
    <div className="metrics">
      <div className="col metrics-inner">
        <div className="metric">
          <div className="metric-label">Latencia total</div>
          <div className="metric-value mono">{(met.total_ms / 1000).toFixed(1).replace('.', ',')} s</div>
        </div>
        <div className="metric">
          <div className="metric-label">Bytes a internet</div>
          <div className="metric-value mono ok">{met.bytes_out_internet}</div>
        </div>
        <div className="metric wide">
          <div className="metric-label">Por nodo · {met.task_id}</div>
          {Object.entries(met.per_node).map(([n, ms]) => (
            <div key={n} className="bar-row mono small">
              <span>{n}</span>
              <span className="bar">
                <span style={{ width: `${(ms / max) * 100}%` }} />
              </span>
              <span className="muted">{ms} ms</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Borradores por hilo: cambiar de hilo no pierde lo que estabas escribiendo. */
const drafts = new Map<string, string>()

function Composer({ placeholder, onSend, disabled, draftKey = '#escena' }: { placeholder: string; onSend: (t: string) => void; disabled?: boolean; draftKey?: string }) {
  const [v, setRaw] = useState(() => drafts.get(draftKey) ?? '')
  const setV = (x: string) => {
    drafts.set(draftKey, x)
    setRaw(x)
  }
  return (
    <form
      data-testid="composer"
      className="composer"
      onSubmit={(e) => {
        e.preventDefault()
        const t = v.trim()
        if (!t || disabled) return
        onSend(t)
        setV('')
      }}
    >
      <div className="col composer-inner">
        <input value={v} onChange={(e) => setV(e.target.value)} disabled={disabled} placeholder={disabled ? 'coordinador desconectado · reintentando…' : placeholder} />
        <button type="submit" className="btn" disabled={disabled || !v.trim()}>
          Enviar <kbd>↵</kbd>
        </button>
      </div>
    </form>
  )
}

/* ───────────── Alertas en vivo ───────────── */

function Toasts({ s, onThread }: { s: State; onThread: (id: string) => void }) {
  const [gone, setGone] = useState<Set<string>>(new Set())
  const live = s.alerts.filter((w) => !gone.has(w.watch_id))
  useEffect(() => {
    if (!live.length) return
    const t = setTimeout(() => setGone((g) => new Set([...g, ...live.map((w) => w.watch_id)])), 12_000)
    return () => clearTimeout(t)
  }, [live.length]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!live.length) return null
  const close = (w: Watch) => setGone((g) => new Set([...g, w.watch_id]))
  return (
    <div className="toasts">
      {live.map((w) => (
        <div key={w.watch_id} className="toast" data-testid="toast">
          <button
            className="toast-main"
            onClick={() => {
              onThread(w.thread_id)
              close(w)
            }}
          >
            <span className="strong">🔔 Vi {w.label_es ?? w.label}</span>
            <span className="muted small">
              {s.members[w.fired_by ?? '']?.name ?? w.fired_by} · {w.label} {Math.round((w.confidence ?? 0) * 100)}%
            </span>
          </button>
          <button className="toast-x" aria-label="Cerrar" onClick={() => close(w)}>
            ×
          </button>
        </div>
      ))}
    </div>
  )
}

function TitleEdit({ t }: { t: Thread }) {
  const [edit, setEdit] = useState<string | null>(null)
  const save = () => {
    const v = edit?.trim()
    if (v && v !== t.title) source.renameThread?.(t.thread_id, v)
    setEdit(null)
  }
  if (edit !== null)
    return (
      <input
        data-testid="title-input"
        className="title-input"
        autoFocus
        value={edit}
        maxLength={80}
        onChange={(e) => setEdit(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save()
          if (e.key === 'Escape') setEdit(null)
        }}
      />
    )
  return (
    <button data-testid="thread-title" className="panel-title title-btn" title="Editar título" onClick={() => setEdit(t.title)}>
      {t.title ? <Rich text={t.title} /> : <span className="muted">Nuevo hilo · escribí y el título será tu primer mensaje</span>} <span className="muted small">✎</span>
    </button>
  )
}
