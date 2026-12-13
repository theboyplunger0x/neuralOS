import { useEffect, useMemo, useRef, useState } from 'react'
import { MockSource } from './data/mock'
import type { ChatMessage, Member, Thread, ThreadLabel } from './data/protocol'
import { useCoord, type State } from './data/store'

const source = new MockSource()

export default function App() {
  const s = useCoord(source)
  const [openId, setOpenId] = useState<string | null>(null)
  const threads = useMemo(() => [...s.threads].reverse(), [s.threads]) // más nuevo arriba
  const open = threads.find((t) => t.thread_id === openId) ?? null

  useEffect(() => {
    if (!openId && threads.length) setOpenId(threads[0].thread_id)
  }, [openId, threads])

  // Al postear en el canal, abrir el hilo nuevo cuando llegue (mock o WS).
  const pendingOpen = useRef<Set<string> | null>(null)
  const post = (text: string, thread_id?: string) => {
    if (!thread_id) pendingOpen.current = new Set(s.threads.map((t) => t.thread_id))
    source.post({ thread_id, text })
  }
  useEffect(() => {
    if (!pendingOpen.current) return
    const nt = s.threads.find((t) => !pendingOpen.current!.has(t.thread_id))
    if (nt) {
      setOpenId(nt.thread_id)
      pendingOpen.current = null
    }
  }, [s.threads])

  return (
    <div className="app">
      <Sidebar s={s} />
      <main className="main">
        <header className="topbar">
          <div className="crumbs">
            <span className="muted">neuralOS</span>
            <span className="slash">/</span>
            <span># escena</span>
            <span className="muted small">· hotspot local, sin internet</span>
          </div>
          <div className="topbar-right">
            <span className="pill mono">
              <span className="dot online" /> coord {source.coordinatorUrl.replace('/ui', '')}
            </span>
            <span className="pill mono">0 B → internet</span>
          </div>
        </header>
        <div className="content">
          <section className="channel">
            <div className="channel-head">
              <h1># escena</h1>
              <p className="muted">Preguntale a @neuralos y las cámaras del lugar se coordinan para responder.</p>
            </div>
            <div className="thread-list">
              {threads.map((t) => (
                <ThreadRow key={t.thread_id} t={t} s={s} active={t.thread_id === openId} onClick={() => setOpenId(t.thread_id)} />
              ))}
            </div>
            <Composer placeholder="Nuevo hilo en #escena — probá: @neuralos ¿dónde está la mochila verde?" onSend={(t) => post(t)} />
          </section>
          {open && <ThreadPanel t={open} s={s} onClose={() => setOpenId(null)} onSend={(text) => post(text, open.thread_id)} />}
        </div>
      </main>
    </div>
  )
}

function Sidebar({ s }: { s: State }) {
  const ms = Object.values(s.members)
  const online = ms.filter((m) => m.status !== 'offline').length
  return (
    <aside className="sidebar">
      <div className="brand">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden><path d="M12 3 22 20H2Z" fill="currentColor" /></svg>
        <span>neuralOS</span>
        <span className="badge subtle">Board</span>
      </div>
      <nav className="nav">
        <div className="nav-title">Canales</div>
        <a className="nav-item active"># escena</a>
      </nav>
      <nav className="nav">
        <div className="nav-title">
          Miembros <span className="muted">{online}/{ms.length}</span>
        </div>
        {ms.map((m) => (
          <div key={m.id} className="member">
            <Avatar m={m} />
            <div className="member-main">
              <div className="member-name">
                {m.name}
                {m.kind !== 'node' && <span className="badge subtle">{m.kind === 'bot' ? 'bot' : 'humano'}</span>}
              </div>
              <div className={`member-status ${m.status}`}>
                {m.status === 'looking' ? 'mirando…' : m.status}
              </div>
            </div>
            {m.battery != null && <Battery v={m.battery} />}
          </div>
        ))}
      </nav>
      {s.map && (
        <nav className="nav">
          <div className="nav-title">Mapa</div>
          {Object.entries(s.map.zones).map(([z, name]) => (
            <div key={z} className="zone">
              <span className="mono muted">{z}</span> {name}
              <span className="muted small mono">
                {Object.entries(s.map!.cameras)
                  .filter(([, c]) => c.sees.some((x) => x.zone === z))
                  .map(([c]) => c)
                  .join(' ')}
              </span>
            </div>
          ))}
        </nav>
      )}
      <div className="sidebar-foot mono muted small">Fior · local only</div>
    </aside>
  )
}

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

function Label({ l }: { l?: ThreadLabel }) {
  if (!l) return null
  return <span className={`label ${l.replace(' ', '-')}`}>{l}</span>
}

const time = (ts: number) => new Date(ts).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })

function ThreadRow({ t, s, active, onClick }: { t: Thread; s: State; active: boolean; onClick: () => void }) {
  const root = t.messages[0]
  const authors = [...new Set(t.messages.map((m) => m.author_id))]
  const typing = s.typing[t.thread_id] ?? []
  return (
    <button className={`thread-row ${active ? 'active' : ''}`} onClick={onClick}>
      <Avatar m={s.members[root.author_id]} />
      <div className="thread-row-main">
        <div className="thread-row-top">
          <span className="strong">{s.members[root.author_id]?.name}</span>
          <span className="muted small mono">{time(t.created_ts)}</span>
          <Label l={t.label} />
        </div>
        <div className="thread-row-text">
          <Rich text={root.text} />
        </div>
        <div className="thread-row-meta muted small">
          <span className="stack">
            {authors.slice(1).map((a) => (
              <span key={a}>{s.members[a]?.avatar}</span>
            ))}
          </span>
          {t.messages.length - 1} respuestas
          {typing.length > 0 && <span className="typing-inline"> · {typingText(typing, s)}</span>}
        </div>
      </div>
    </button>
  )
}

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

function Message({ m, s }: { m: ChatMessage; s: State }) {
  const a = s.members[m.author_id]
  const reactions = s.reactions[m.message_id] ?? []
  return (
    <div className="msg">
      <Avatar m={a} />
      <div className="msg-main">
        <div className="msg-head">
          <span className="strong">{a?.name ?? m.author_id}</span>
          {a && a.kind !== 'human' && <span className="badge subtle">{a.kind === 'bot' ? 'bot' : 'nodo'}</span>}
          {m.meta.latency_ms != null && <span className="muted small mono">{m.meta.latency_ms} ms</span>}
        </div>
        <div className="msg-text">
          <Rich text={m.text} />
        </div>
        {m.attachments.map((at, i) => (
          <figure key={i} className="attachment">
            <img src={imgSrc(at.b64)} alt={at.caption} />
            <figcaption className="mono small muted">{at.caption}</figcaption>
          </figure>
        ))}
        {reactions.length > 0 && (
          <div className="reactions">
            {[...new Set(reactions.map((r) => r.emoji))].map((e) => (
              <span key={e} className="reaction">
                {e} <span className="mono small">{reactions.filter((r) => r.emoji === e).length}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function ThreadPanel({ t, s, onClose, onSend }: { t: Thread; s: State; onClose: () => void; onSend: (t: string) => void }) {
  const end = useRef<HTMLDivElement>(null)
  const typing = s.typing[t.thread_id] ?? []
  const met = s.metrics[t.thread_id]
  useEffect(() => end.current?.scrollIntoView({ behavior: 'smooth' }), [t.messages.length, typing.length])
  return (
    <section className="thread-panel">
      <header className="panel-head">
        <div>
          <div className="small muted">Hilo</div>
          <div className="panel-title">
            <Rich text={t.title} />
          </div>
        </div>
        <div className="panel-head-right">
          <Label l={t.label} />
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>
      </header>
      {met && <MetricsPanel met={met} />}
      <div className="messages">
        {t.messages.map((m) => (
          <Message key={m.message_id} m={m} s={s} />
        ))}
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
      <Composer placeholder="Responder en el hilo…" onSend={onSend} />
    </section>
  )
}

function MetricsPanel({ met }: { met: NonNullable<State['metrics'][string]> }) {
  const max = Math.max(...Object.values(met.per_node), 1)
  return (
    <div className="metrics">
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
  )
}

function Composer({ placeholder, onSend }: { placeholder: string; onSend: (t: string) => void }) {
  const [v, setV] = useState('')
  const send = () => {
    const t = v.trim()
    if (!t) return
    onSend(t)
    setV('')
  }
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault()
        send()
      }}
    >
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />
      <button type="submit" className="btn" disabled={!v.trim()}>
        Enviar <kbd>↵</kbd>
      </button>
    </form>
  )
}
