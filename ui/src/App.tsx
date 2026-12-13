import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { RobotAvatar, ReactionIcon, REACTIONS, reactionLabel } from './RobotAvatar'
import { CoordSource } from './data/coordSource'
import type { ChatMessage, Member, Thread, ThreadLabel } from './data/protocol'
import { useCoord, type State } from './data/store'

const source = new CoordSource()
const ME = 'fior'
const PICKER = REACTIONS

type Sel = { kind: 'channel' } | { kind: 'thread'; id: string } | { kind: 'member'; id: string } | { kind: 'overview' } | { kind: 'activity' } | { kind: 'new' }
type IconName = 'sidebar' | 'plus' | 'chat' | 'network' | 'activity' | 'camera' | 'sun' | 'moon' | 'connect'
function Icon({name}: {name: IconName}) {
  const paths: Record<IconName, string> = {
    sidebar:'M3 4h18v16H3z M9 4v16', plus:'M12 5v14 M5 12h14', chat:'M4 4h16v12H9l-5 4z',
    network:'M5 5l14 7-14 7 M5 5v14 M3 3h4v4H3z M17 10h4v4h-4z M3 17h4v4H3z',
    activity:'M3 12h4l3-7 4 14 3-7h4', camera:'M3 6h18v14H3z M8 6l2-3h4l2 3 M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    sun:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1 1 M18 18l1 1 M5 19l1-1 M18 6l1-1',
    moon:'M20 15A8 8 0 0 1 9 4a8 8 0 1 0 11 11', connect:'M8 3v5 M16 3v5 M6 8h12v4a6 6 0 0 1-12 0z M12 18v4'
  }
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>
}
function Mark() {
  return <span className="neural-mark" aria-hidden="true"><svg viewBox="0 0 48 48"><path fill="currentColor" d="M13 34V15h6v3c2-3 5-4 8-3 6 1 8 4 8 10v9h-6v-9c0-4-1-5-4-5-4 0-6 2-6 6v8z"/></svg></span>
}
const memberName = (member?: Member) => member?.kind === 'bot' ? 'Neural' : member?.name ?? 'Device'

export default function App() {
  const s = useCoord(source)
  const [sel, setSel] = useState<Sel | null>({kind:'new'})
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('neural.sidebar') === 'closed')
  const [theme, setTheme] = useState(() => localStorage.getItem('neural.theme') || 'dark')
  const [connecting, setConnecting] = useState(false)
  const threads = useMemo(() => [...s.threads].reverse(), [s.threads])
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('neural.theme',theme) },[theme])
  useEffect(() => { localStorage.setItem('neural.sidebar',collapsed ? 'closed' : 'open') },[collapsed])
  useEffect(() => {
    if (!sel && threads.length) setSel({kind:'thread',id:threads.find(t=>t.thread_id==='th_general')?.thread_id ?? threads[0].thread_id})
  },[sel,threads])
  const pendingOpen = useRef<Set<string> | null>(null)
  useEffect(() => {
    const before = pendingOpen.current
    if (!before) return
    const nt = s.threads.find(t=>!before.has(t.thread_id))
    if(nt) { pendingOpen.current = null; setSel({kind:'thread',id:nt.thread_id}) }
  },[s.threads])
  const post = (text: string, thread_id?: string) => {
    if(!thread_id) pendingOpen.current = new Set(s.threads.map(t=>t.thread_id))
    source.post({thread_id,text:text.replace(/@neural\b/ig,'@neuralos')})
  }
  const thread = sel?.kind==='thread' ? threads.find(t=>t.thread_id===sel.id) : undefined
  const member = sel?.kind==='member' ? s.members[sel.id] : undefined
  const title = thread?.title ?? (member ? memberName(member) : sel?.kind==='overview' ? 'Overview' : sel?.kind==='activity' ? 'Activity' : sel?.kind==='new' ? 'New conversation' : 'Workspace')
  return <div className={`app ${collapsed ? 'sidebar-collapsed' : ''}`}>
    <Sidebar s={s} threads={threads} sel={sel} onSelect={setSel} collapsed={collapsed} onConnect={()=>setConnecting(true)} />
    <main className="main">
      <header className="topbar">
        <div className="crumbs">
          <button className="icon-button" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={()=>setCollapsed(!collapsed)}><Icon name="sidebar"/></button>
          <Mark/><span className="header-name">Neural</span><span className="header-separator"/><span className="crumb-title">{title.replace(/@neuralos\s*/ig,'@Neural ')}</span>
        </div>
        <div className="topbar-right">
          <button className="connection-button" title="Connect devices" onClick={()=>setConnecting(true)}><span className={`dot ${s.connected ? 'online' : 'offline'}`}/><span>{s.connected ? 'Connected' : 'Reconnecting'}</span></button>
          <button className="icon-button" aria-label={theme==='dark' ? 'Use light theme' : 'Use dark theme'} onClick={()=>setTheme(theme==='dark' ? 'light' : 'dark')}><Icon name={theme==='dark' ? 'sun' : 'moon'}/></button>
        </div>
      </header>
      {s.notices['*'] && <div className="connection-notice" role="status">{s.notices['*']}</div>}
      <ErrorBoundary key={sel?.kind + (thread?.thread_id ?? member?.id ?? '')}>
        {sel?.kind==='overview' ? <Overview s={s} onMember={id=>setSel({kind:'member',id})} onConnect={()=>setConnecting(true)}/> :
          sel?.kind==='activity' ? <Activity s={s} onMember={id=>setSel({kind:'member',id})}/> :
          thread ? <ThreadView t={thread} s={s} onSend={text=>post(text,thread.thread_id)} onMember={id=>setSel({kind:'member',id})}/> :
          member ? <MemberView m={member} s={s} onThread={id=>setSel({kind:'thread',id})}/> :
          <ChannelView s={s} threads={threads} fresh={sel?.kind==='new'} onConnect={()=>setConnecting(true)} onThread={id=>setSel({kind:'thread',id})} onSend={text=>post(sel?.kind==='new' && !/@neural(?:os)?\b/i.test(text) ? '@neuralos '+text : text)}/>}
      </ErrorBoundary>
    </main>
    {connecting && <ConnectionDialog onClose={()=>setConnecting(false)}/>}
  </div>
}

function ConnectionDialog({onClose}: {onClose:()=>void}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [addresses,setAddresses] = useState<string[]>([])
  const [copied,setCopied] = useState('')
  useEffect(()=>{
    ref.current?.showModal()
    const abort = new AbortController()
    fetch('/desktop-info',{signal:abort.signal}).then(r=>r.json()).then(data=>setAddresses(Array.isArray(data.addresses) ? data.addresses.filter((x:unknown)=>typeof x==='string') : [])).catch(()=>{})
    return ()=>abort.abort()
  },[])
  return <dialog ref={ref} className="connect-dialog" onCancel={onClose} onClick={event=>{if(event.target===event.currentTarget)onClose()}}>
    <div className="dialog-heading"><h2>Connect a device</h2><button className="icon-button" aria-label="Close connection dialog" onClick={onClose}>×</button></div>
    <p className="muted">Open Neural on your phone and enter this address.</p>
    {addresses.length ? addresses.map(address=><button key={address} className="address-copy" onClick={()=>navigator.clipboard.writeText(address).then(()=>setCopied(address))}><code>{address}</code><span>{copied===address ? 'Copied' : 'Copy'}</span></button>) : <code className="address-copy">http://YOUR-MAC-IP:5173</code>}
    <p className="small muted">Use the same Wi-Fi or hotspot.</p>
  </dialog>
}

/* ───────────── Error boundary ───────────── */

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error) {
    console.error('[Neural UI]', error)
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="crash">
        <div className="crash-title">Something went wrong</div>
        <pre className="mono small">{this.state.error.message}</pre>
        <button className="btn" onClick={() => this.setState({ error: null })}>
          Retry
        </button>
      </div>
    )
  }
}

/* ───────────── Sidebar ───────────── */

function Sidebar({s,threads,sel,onSelect,collapsed,onConnect}: {s:State;threads:Thread[];sel:Sel|null;onSelect:(x:Sel)=>void;collapsed:boolean;onConnect:()=>void}) {
  const members = Object.values(s.members)
  const nodes = members.filter(m=>m.kind==='node')
  const general = threads.find(t=>t.thread_id==='th_general')
  const active = (kind:Sel['kind'],id?:string)=>sel?.kind===kind && (!id || ('id' in sel && sel.id===id))
  const chooseAssistant = ()=>onSelect(general ? {kind:'thread',id:general.thread_id} : {kind:'channel'})
  return <aside className="sidebar" aria-label="Navigation">
    <div className="sidebar-top"><span className="traffic-space"/></div>
    <button className="new-chat" title="New conversation" onClick={()=>onSelect({kind:'new'})}><Icon name="plus"/><span>New conversation</span></button>
    <nav className="nav primary-nav" aria-label="Views">
      <button className={`nav-item ${general && active('thread',general.thread_id) ? 'active' : ''}`} title="Assistant" onClick={chooseAssistant}><Icon name="chat"/><span>Assistant</span></button>
      <button className={`nav-item ${active('channel') ? 'active' : ''}`} title="Workspace" onClick={()=>onSelect({kind:'channel'})}><Icon name="network"/><span>Workspace</span></button>
      <button className={`nav-item ${active('overview') ? 'active' : ''}`} title="Overview" onClick={()=>onSelect({kind:'overview'})}><Icon name="network"/><span>Overview</span></button>
      <button className={`nav-item ${active('activity') ? 'active' : ''}`} title="Activity" onClick={()=>onSelect({kind:'activity'})}><Icon name="activity"/><span>Activity</span></button>
    </nav>
    {!collapsed && <>
      <nav className="nav" aria-label="Conversations"><div className="nav-title">Conversations</div>
        {threads.filter(t=>t.thread_id!==general?.thread_id).map(t=><button key={t.thread_id} className={`nav-item chat ${active('thread',t.thread_id)?'active':''}`} onClick={()=>onSelect({kind:'thread',id:t.thread_id})}><span className={`label-dot ${labelClass(t.label)}`}/><span className="chat-title">{t.title.replace(/@neuralos\s*/ig,'')}</span></button>)}

      </nav>
      <nav className="nav" aria-label="Devices"><div className="nav-title">Devices <span>{nodes.length}</span></div>
        {nodes.map(m=><button key={m.id} className={`member ${active('member',m.id)?'active':''}`} onClick={()=>onSelect({kind:'member',id:m.id})}><Avatar m={m}/><span className="member-main"><span className="member-name">{memberName(m)}</span><span className={`member-status ${m.status}`}>{m.status==='looking'?'Active':m.status==='online'?'Available':'Offline'}</span></span>{m.battery!=null && <Battery v={m.battery}/>}</button>)}
        {!nodes.length && <button className="nav-item muted" onClick={onConnect}><Icon name="plus"/><span>Connect a device</span></button>}
      </nav>
      <nav className="nav participants" aria-label="People"><div className="nav-title">People</div>{members.filter(m=>m.kind!=='node').map(m=><button key={m.id} className={`member ${active('member',m.id)?'active':''}`} onClick={()=>onSelect({kind:'member',id:m.id})}><Avatar m={m}/><span>{memberName(m)}</span></button>)}</nav>
    </>}
    <button className="sidebar-foot" title="Connect devices" onClick={onConnect}><Icon name="connect"/>{!collapsed && <span>Connect devices</span>}</button>
  </aside>
}

function Overview({s,onMember,onConnect}: {s:State;onMember:(id:string)=>void;onConnect:()=>void}) {
  const nodes=Object.values(s.members).filter(m=>m.kind==='node')
  const online=nodes.filter(m=>m.status!=='offline').length
  return <section className="view"><div className="scroll"><div className="col utility-view">
    <div className="overview-heading"><h1>Your network</h1><button className="outline-button" onClick={onConnect}>Connect device</button></div>
    <div className="network-stats"><div><strong>{nodes.length}</strong><span>Devices</span></div><div><strong>{online}</strong><span>Online</span></div><div><strong>{nodes.filter(m=>m.status==='looking').length}</strong><span>Active</span></div></div>
    <div className="topology"><div className="coordinator-node"><Mark/><div><strong>This Mac</strong><span>Coordinator</span></div><span className={`dot ${s.connected?'online':'offline'}`}/></div>
      {nodes.length>0 && <div className="topology-branches">{nodes.map(m=><button key={m.id} onClick={()=>onMember(m.id)}><Icon name="camera"/><strong>{m.name}</strong><span>{m.status==='looking'?'Active':m.status==='online'?'Available':'Offline'}</span></button>)}</div>}
      {!nodes.length && <p className="small muted topology-empty">Connect a device to grow your network.</p>}
    </div>
    <h2 className="section-heading">Map</h2>
    {!Object.keys(s.map?.zones??{}).length && <p className="small muted">Zones appear when camera nodes connect.</p>}
    {Object.entries(s.map?.zones??{}).map(([zone,name])=><div className="zone" key={zone}><span className="zone-key">{zone}</span><span className="zone-name">{name}</span><span className="zone-cams">{camsForZone(s,zone).map(id=><button key={id} className="cam-chip" onClick={()=>onMember(id)}>{s.members[id]?.name??id}</button>)}</span></div>)}
  </div></div></section>
}
function Activity({s,onMember}: {s:State;onMember:(id:string)=>void}) {
  const reports=Object.values(s.reports).sort((a,b)=>(b.received_ms ?? b.timestamp_ms)-(a.received_ms ?? a.timestamp_ms))
  return <section className="view"><div className="scroll"><div className="col utility-view"><h1>Activity</h1><p className="muted small">Latest report from each device.</p>
    {!reports.length && <div className="empty-state"><Icon name="activity"/><h2>Nothing to report yet</h2><p>Enable a camera to see its detections here.</p></div>}
    {reports.map(report=><button key={report.member_id} className="activity-row" onClick={()=>onMember(report.member_id)}><span className="activity-device">{report.member_id}<small>{report.device}</small></span><span className="activity-result">{report.objects.length?report.objects.map(o=>`${o.label} ${Math.round(o.confidence*100)}%`).join(', '):'No objects detected'}</span><time>{time(report.timestamp_ms)}</time></button>)}
  </div></div></section>
}

const camsForZone = (s: State, z: string) =>
  Object.entries(s.map?.cameras ?? {})
    .filter(([, c]) => c.sees.some((x) => x.zone === z))
    .map(([c]) => c)

/* ───────────── Views ───────────── */

function ChannelView({ s, threads, onThread, onSend, fresh = false, onConnect }: { s: State; threads: Thread[]; onThread: (id: string) => void; onSend: (t: string) => void; fresh?: boolean; onConnect:()=>void }) {
  return (
    <section className="view">
      <div className="scroll">
        <div className="col">
          {fresh ? <div className="welcome"><Mark/><h1>What should we do here?</h1><button className="outline-button" onClick={onConnect}>Connect a device</button></div> : <><div className="view-head">
            <h1>Workspace</h1>
            <p className="muted">Start a conversation with your connected devices.</p>
          </div>
          {threads.map((t) => {
            const root = t.messages[0]
            return (
              <button key={t.thread_id} className="thread-card" onClick={() => onThread(t.thread_id)}>
                <Avatar m={root && s.members[root.author_id]} />
                <span className="thread-card-main">
                  <span className="thread-card-top">
                    <span className="strong">{(root && s.members[root.author_id]?.name) ?? 'Unknown'}</span>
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
          })}</>}
        </div>
      </div>
      <Composer disabled={!s.connected} placeholder={fresh ? "Message Neural…" : "Ask @Neural and your devices…"} onSend={onSend} />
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
              <h1>{memberName(m)}</h1>
              <p className="muted">
                {m.kind === 'node' ? 'Camera node' : m.kind === 'bot' ? 'Coordinator' : 'Person'} · {m.status} · Last seen {time(m.last_seen)}
              </p>
            </div>
            {m.battery != null && <Battery v={m.battery} />}
          </div>
          {zones.length > 0 && (
            <div className="card">
              <div className="metric-label">Coverage</div>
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
                Latest detection · {s.reports[m.id].device ?? ''} · {s.reports[m.id].inference_ms} ms · {time(s.reports[m.id].timestamp_ms)}
              </div>
              {s.reports[m.id].objects.length === 0 && <div className="mono small muted">No objects</div>}
              {s.reports[m.id].objects.map((o, i) => (
                <div key={i} className="mono small">
                  {o.label} {Math.round(o.confidence * 100)}%{' '}
                  <span className="muted">[{o.box.map((v) => Math.round(v)).join(', ')}]</span>
                </div>
              ))}
            </div>
          )}
          <div className="metric-label section">Recent messages</div>
          {msgs.length === 0 && <p className="muted small">No messages yet.</p>}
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
          <div className="panel-title">
            <Rich text={t.title} />
          </div>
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
      <Composer disabled={!s.connected} placeholder={withBot ? 'Message Neural…' : 'Message @Neural…'} onSend={onSend} />
    </section>
  )
}

/* ───────────── Pieces ───────────── */

function Avatar({ m, size = 28 }: { m?: Member; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.5 }}>
      <RobotAvatar seed={m?.id ?? 'unknown'} coordinator={m?.kind === 'bot'}/>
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
  const text: Record<string,string> = {buscando:'Searching',encontrado:'Found','no encontrado':'Not found'}
  return <span className={`label ${labelClass(l)}`}>{text[l] ?? l}</span>
}

const time = (ts: number) => new Date(ts).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })

function typingText(ids: string[], s: State) {
  return ids.map((id) => `${memberName(s.members[id])} ${s.members[id]?.kind === 'node' ? 'is observing' : 'is thinking'}…`).join(' · ')
}

function Rich({ text }: { text: string }) {
  const content = text.replace(/[\p{Extended_Pictographic}\uFE0F\u200D\u20E3]/gu, '')
  return (
    <>
      {content.split(/(@\w+)/g).map((p, i) =>
        p.startsWith('@') ? (
          <span key={i} className="mention">
            {p.toLowerCase()==='@neuralos' ? '@Neural' : p}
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
    <div className={`msg ${a?.kind === 'human' ? 'from-user' : 'from-agent'}`}>
      <button className="avatar-btn" onClick={() => onMember(m.author_id)} aria-label={`View ${a ? memberName(a) : m.author_id}`}>
        <Avatar m={a} />
      </button>
      <div className="msg-main">
        <div className="msg-head">
          <button className="name-btn strong" onClick={() => onMember(m.author_id)}>
            {a ? memberName(a) : m.author_id}
          </button>
          {a && a.kind !== 'human' && <span className="badge subtle">{a.kind === 'bot' ? 'bot' : 'node'}</span>}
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
                title={reactionLabel(e)+' · '+who.map(r=>s.members[r.author_id] ? memberName(s.members[r.author_id]) : r.author_id).join(', ')}
                aria-label={reactionLabel(e)+' reaction, '+who.length}
                onClick={() => toggle(e)}
              >
                <ReactionIcon value={e}/> <span className="mono small">{who.length}</span>
              </button>
            )
          })}
          <span className="picker-wrap">
            <button data-testid="add-reaction" className="reaction add" aria-label="Add reaction" onClick={() => setPicker((p) => !p)}>
              <Icon name="plus"/>
            </button>
            {picker && (
              <span className="picker" onMouseLeave={() => setPicker(false)}>
                {PICKER.map((e) => (
                  <button
                    key={e}
                    aria-label={'React: '+reactionLabel(e)}
                    title={reactionLabel(e)}
                    onClick={() => {
                      if (!reactions.some((r) => r.emoji === e && r.author_id === ME)) toggle(e)
                      setPicker(false)
                    }}
                  >
                    <ReactionIcon value={e}/>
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
          <div className="metric-label">Total latency</div>
          <div className="metric-value mono">{(met.total_ms / 1000).toFixed(1).replace('.', ',')} s</div>
        </div>
        <div className="metric">
          <div className="metric-label">Internet traffic</div>
          <div className="metric-value mono ok">{met.bytes_out_internet}</div>
        </div>
        <div className="metric wide">
          <div className="metric-label">Per device · {met.task_id}</div>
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

function Composer({ placeholder, onSend, disabled }: { placeholder: string; onSend: (t: string) => void; disabled?: boolean }) {
  const [v, setV] = useState('')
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
        <input value={v} onChange={(e) => setV(e.target.value)} disabled={disabled} placeholder={disabled ? 'Connecting to coordinator…' : placeholder} />
        <button type="submit" aria-label="Send message" className="btn" disabled={disabled || !v.trim()}>
          <span>Send</span><kbd>↑</kbd>
        </button>
      </div>
    </form>
  )
}
