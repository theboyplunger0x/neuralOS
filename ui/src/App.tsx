import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { RobotAvatar, ReactionIcon, REACTIONS, reactionLabel } from './RobotAvatar'
import { CoordSource } from './data/coordSource'
import type { ChatMessage, Member, Thread, ThreadLabel, Watch } from './data/protocol'
import { useCoord, type State } from './data/store'

const source = new CoordSource()
const ME = 'local-user'
const PICKER = REACTIONS

type Sel = { kind: 'channel' } | { kind: 'thread'; id: string } | { kind: 'member'; id: string } | { kind: 'overview' } | { kind: 'new' }
type IconName = 'sidebar' | 'plus' | 'chat' | 'network' | 'activity' | 'camera' | 'sun' | 'moon' | 'connect' | 'profile'
function Icon({name}: {name: IconName}) {
  const paths: Record<IconName, string> = {
    profile:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4 21v-2a8 8 0 0 1 16 0v2',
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
const memberName = (member?: Member) => member?.kind === 'bot' ? 'neural' : member?.name ?? 'Device'

export default function App() {
  const s = useCoord(source)
  const [sel, setSel] = useState<Sel | null>(() => { try { return JSON.parse(localStorage.getItem('neural.selection') || 'null') } catch { return null } })
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('neural.sidebar') === 'closed')
  const [theme, setTheme] = useState(() => localStorage.getItem('neural.theme') || 'dark')
  const [connecting, setConnecting] = useState(false)
  const [editingProfile,setEditingProfile] = useState(false)
  const person = Object.values(s.members).find(m=>m.id===ME)
  const profilePrompted = useRef(false)
  useEffect(()=>{
    if(s.connected && !person && !profilePrompted.current) {profilePrompted.current=true;setEditingProfile(true)}
  },[s.connected,person])
  const threads = useMemo(() => [...s.threads].reverse(), [s.threads])
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('neural.theme',theme) },[theme])
  useEffect(() => { localStorage.setItem('neural.sidebar',collapsed ? 'closed' : 'open') },[collapsed])
  useEffect(() => {
    if (!sel && threads.length) setSel({kind:'thread',id:threads[0].thread_id})
  },[sel,threads])
  useEffect(() => { if(sel) localStorage.setItem('neural.selection', JSON.stringify(sel)) }, [sel])
  const pendingOpen = useRef<Set<string> | null>(null)
  useEffect(() => {
    const before = pendingOpen.current
    if (!before) return
    const nt = s.threads.find(t=>!before.has(t.thread_id))
    if(nt) { pendingOpen.current = null; setSel({kind:'thread',id:nt.thread_id}) }
  },[s.threads])
  const post = (text: string, thread_id?: string) => {
    if(!thread_id) pendingOpen.current = new Set(s.threads.map(t=>t.thread_id))
    const normalized = text.replace(/@neural\b/ig,'@neuralos')
    source.post({thread_id,text:!thread_id && !/@neuralos\b/i.test(normalized) ? '@neuralos '+normalized : normalized})
  }
  const thread = sel?.kind==='thread' ? threads.find(t=>t.thread_id===sel.id) : undefined
  const member = sel?.kind==='member' ? s.members[sel.id] : undefined
  return <div className={`app ${collapsed ? 'sidebar-collapsed' : ''}`}>
    <Sidebar s={s} threads={threads} sel={sel} onSelect={setSel} collapsed={collapsed} onConnect={()=>setConnecting(true)} onProfile={()=>setEditingProfile(true)} />
    <main className="main">
      <header className="topbar">
        <div className="crumbs">
          <button className="icon-button" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={()=>setCollapsed(!collapsed)}><Icon name="sidebar"/></button>
          <Mark/>
        </div>
        <div className="topbar-right">
          <button className="icon-button" aria-label="Network overview" title="Network overview" onClick={()=>setSel({kind:'overview'})}><Icon name="network"/></button>
          {!s.connected && <span className="small muted" role="status">Reconnecting…</span>}
          <button className="icon-button" aria-label={theme==='dark' ? 'Use light theme' : 'Use dark theme'} onClick={()=>setTheme(theme==='dark' ? 'light' : 'dark')}><Icon name={theme==='dark' ? 'sun' : 'moon'}/></button>
        </div>
      </header>
      {s.notices['*'] && <div className="connection-notice" role="status">{s.notices['*']}</div>}
      <ErrorBoundary key={sel?.kind + (thread?.thread_id ?? member?.id ?? '')}>
        {sel?.kind==='overview' ? <Overview s={s} onMember={id=>setSel({kind:'member',id})} onConnect={()=>setConnecting(true)}/> :
          thread ? <ThreadView t={thread} s={s} onSend={text=>post(text,thread.thread_id)} onMember={id=>setSel({kind:'member',id})}/> :
          member ? <MemberView m={member} s={s} onEditProfile={member.id===ME?()=>setEditingProfile(true):undefined} onThread={id=>setSel({kind:'thread',id})}/> :
          <ChannelView s={s} threads={threads} fresh={sel?.kind==='new'} onConnect={()=>setConnecting(true)} onThread={id=>setSel({kind:'thread',id})} onSend={text=>post(sel?.kind==='new' && !/@neural(?:os)?\b/i.test(text) ? '@neuralos '+text : text)}/>}
      </ErrorBoundary>
    </main>
    {editingProfile && <ProfileDialog member={person} onClose={()=>setEditingProfile(false)}/>}
    {connecting && <ConnectionDialog onClose={()=>setConnecting(false)}/>}
    <Toasts s={s} onThread={id=>setSel({kind:'thread',id})}/>
  </div>
}

function ProfileDialog({member,onClose}: {member?:Member;onClose:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null)
  const [name,setName]=useState(member?.name??'')
  const [color,setColor]=useState(member?.color??0)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  useEffect(()=>{ref.current?.showModal()},[])
  return <dialog ref={ref} className="connect-dialog profile-dialog" onCancel={event=>{if(!member)event.preventDefault();else onClose()}}>
    <form onSubmit={async event=>{
      event.preventDefault();if(saving)return;setSaving(true);setError('')
      try {
        const response=await fetch('/v1/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,color})})
        const data=await response.json()
        if(!response.ok)throw new Error(data.error??'Could not save profile')
        onClose()
      } catch(error) {setError(error instanceof Error?error.message:'Could not save profile')} finally {setSaving(false)}
    }}>
      <div className="dialog-heading"><h2>{member?'Your profile':'Create your profile'}</h2>{member&&<button type="button" className="icon-button" aria-label="Close profile" onClick={onClose}>×</button>}</div>
      <label className="profile-label" htmlFor="profile-name">Name</label>
      <input id="profile-name" autoFocus required maxLength={60} value={name} placeholder="Your name" onChange={e=>setName(e.target.value)}/>
      <span className="profile-label">Avatar</span>
      <div className="profile-colors">{Array.from({length:8},(_,i)=><button key={i} type="button" aria-label={`Avatar color ${i+1}`} aria-pressed={color===i} onClick={()=>setColor(i)}><RobotAvatar seed={`profile:${i}`}/></button>)}</div>
      {error&&<p role="alert">{error}</p>}
      <button type="submit" className="btn" disabled={!name.trim()||saving}>{saving?'Saving…':member?'Save':'Continue'}</button>
    </form>
  </dialog>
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
    <p className="muted">Open neural on your phone and enter this address.</p>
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
    console.error('[neural UI]', error)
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

function Sidebar({s,threads,sel,onSelect,collapsed,onConnect,onProfile}: {s:State;threads:Thread[];sel:Sel|null;onSelect:(x:Sel)=>void;collapsed:boolean;onConnect:()=>void;onProfile:()=>void}) {
  const members = Object.values(s.members)
  const active = (kind:Sel['kind'],id?:string)=>sel?.kind===kind && (!id || ('id' in sel && sel.id===id))
  return <aside className="sidebar" aria-label="Navigation">
    <div className="sidebar-top"><span className="traffic-space"/></div>
    <button className="new-chat" title="New conversation" onClick={()=>onSelect({kind:'new'})}><Icon name="plus"/><span>New conversation</span></button>
    <nav className="nav primary-nav" aria-label="Views">
      <button className={`nav-item ${active('channel') ? 'active' : ''}`} title="Workspace" onClick={()=>onSelect({kind:'channel'})}><Icon name="chat"/><span>Workspace</span></button>
    </nav>
    {!collapsed && <>
      <nav className="nav" aria-label="Conversations"><div className="nav-title">Conversations</div>
        {threads.map(t=><button key={t.thread_id} className={`nav-item chat ${active('thread',t.thread_id)?'active':''}`} onClick={()=>onSelect({kind:'thread',id:t.thread_id})}><span className={`label-dot ${labelClass(t.label)}`}/><span className="chat-title">{titleOf(t).replace(/@neuralos\s*/ig,'')}</span>{Object.values(s.watches).some(w=>w.thread_id===t.thread_id && w.state==='fired') && <span className="bell" title="Alert triggered" aria-label="Alert triggered"/>}</button>)}

      </nav>
      <nav className="nav" aria-label="Alerts" data-testid="watches"><div className="nav-title">Alerts <span>{Object.values(s.watches).filter(w=>w.state==='active').length} active</span></div>
        {Object.values(s.watches).reverse().map(w=><button key={w.watch_id} className={`nav-item watch ${w.state}`} onClick={()=>onSelect({kind:'thread',id:w.thread_id})}><span className={`dot ${w.state==='fired'?'fired':'looking'}`}/><span className="chat-title">{w.label} <span className="muted small">{w.label_es}</span></span><span className="small muted mono">{w.state==='fired' ? `${memberName(s.members[w.fired_by??''])} ${Math.round((w.confidence??0)*100)}%` : 'active'}</span></button>)}
        {!Object.keys(s.watches).length && <div className="nav-empty small">Try “avisame cuando veas una mochila”</div>}
      </nav>
      <nav className="nav" aria-label="Members" hidden={!members.length}><div className="nav-title">Members <span>{members.filter(m=>m.status!=='offline').length}/{members.length}</span></div>
        {members.map(m=><button key={m.id} className={`member ${active('member',m.id)?'active':''}`} onClick={()=>onSelect({kind:'member',id:m.id})}><Avatar m={m}/><span className="member-main"><span className="member-name">{memberName(m)}</span><span className={`member-status ${m.status}`}>{m.kind==='bot'?`Coordinator · ${m.detail??statusText(m)}`:m.kind==='human'?'Person':statusText(m)}{m.kind==='node' && s.reports[m.id] && (m.status==='online'||m.status==='looking') && <span className="dets"> · {labelsOf(s.reports[m.id])||'nothing'}</span>}</span></span>{m.battery!=null && <Battery v={m.battery}/>}</button>)}
      </nav>
      <nav className="nav" aria-label="Map" hidden={!Object.keys(s.map?.zones??{}).length}><div className="nav-title">Map</div>
        {Object.entries(s.map?.zones??{}).map(([zone,name])=><div className="zone" key={zone}><span className="zone-name">{name}</span><span className="zone-cams">{camsForZone(s,zone).map(id=><button key={id} className="cam-chip" onClick={()=>onSelect({kind:'member',id})}>{s.members[id]?.name??id}</button>)}</span></div>)}
      </nav>
    </>}
    <button className="profile-shortcut" title="Your profile" onClick={onProfile}><Icon name="profile"/>{!collapsed&&<span>Your profile</span>}</button>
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
      {nodes.length>0 && <div className="topology-branches">{nodes.map(m=><button key={m.id} onClick={()=>onMember(m.id)}><Icon name="camera"/><strong>{m.name}</strong><span className={`member-status ${m.status}`}>{statusText(m)}</span></button>)}</div>}
      {!nodes.length && <p className="small muted topology-empty">Connect a device to grow your network.</p>}
    </div>
    <Harness s={s}/>
    <h2 className="section-heading">Map</h2>
    {!Object.keys(s.map?.zones??{}).length && <p className="small muted">Zones appear when camera nodes connect.</p>}
    {Object.entries(s.map?.zones??{}).map(([zone,name])=><div className="zone" key={zone}><span className="zone-key">{zone}</span><span className="zone-name">{name}</span><span className="zone-cams">{camsForZone(s,zone).map(id=><button key={id} className="cam-chip" onClick={()=>onMember(id)}>{s.members[id]?.name??id}</button>)}</span></div>)}
  </div></div></section>
}
const statusText = (m: Member) =>
  m.status === 'looking' ? 'Observing' : m.status === 'online' ? 'Available' : m.status === 'stale'
    ? `No signal${m.last_report ? ` · last report ${Math.max(0, Math.round((Date.now() - m.last_report) / 1000))} s ago` : ''}` : 'Offline'
const labelsOf = (r: State['reports'][string]) => [...new Set(r.objects.map((o) => o.label))].slice(0, 3).join(', ')
const titleOf = (t: Thread) => t.title || 'New conversation'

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
            <p className="muted"></p>
          </div>
          {threads.map((t) => {
            const root = t.messages[0]
            return (
              <button key={t.thread_id} className="thread-card" onClick={() => onThread(t.thread_id)}>
                <Avatar m={root && s.members[root.author_id]} />
                <span className="thread-card-main">
                  <span className="thread-card-top">
                    <span className="strong">{(root && s.members[root.author_id]?.name) ?? (root?.author_id==='fior'?'You':root?.author_id==='neuralos'?'neural':'Device')}</span>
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
      <Composer disabled={!s.connected} placeholder={fresh ? "Message neural…" : "Message neural…"} onSend={onSend} />
    </section>
  )
}

function CoordinatorModel() {
  const [models,setModels]=useState<{name:string;size:number}[]>([])
  const [selected,setSelected]=useState('')
  const [choice,setChoice]=useState('')
  const [loaded,setLoaded]=useState(false)
  const [loading,setLoading]=useState(false)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const [ready,setReady]=useState(false)
  const refresh=async()=>{
    try {
      const response=await fetch('/v1/models')
      const data=await response.json()
      if(!response.ok)throw new Error(data.error??'Ollama unavailable')
      setModels(data.models);setSelected(data.selected);setLoading(data.loading);setLoaded(data.loaded)
      setChoice(current=>current||data.selected);setError('');setReady(true)
    } catch(error) {setReady(true);setError(error instanceof Error?error.message:'Could not load models')}
  }
  useEffect(()=>{void refresh()},[])
  useEffect(()=>{
    if(!loading)return
    const timer=setInterval(()=>void refresh(),2000)
    return ()=>clearInterval(timer)
  },[loading])
  return <div className="card coordinator-model"><label className="metric-label" htmlFor="coordinator-model">Local model</label>
    {models.length>0 ? <><select id="coordinator-model" value={choice} disabled={saving||loading} onChange={event=>setChoice(event.target.value)}>
      {!models.some(m=>m.name===choice)&&<option value={choice} disabled>{choice} · not installed</option>}
      {models.map(m=><option key={m.name} value={m.name}>{m.name} · {(m.size/1e9).toFixed(1)} GB</option>)}
    </select><button className="outline-button" disabled={saving||loading||(choice===selected&&loaded)||!models.some(m=>m.name===choice)} onClick={async()=>{
      setSaving(true);setError('')
      try {
        const response=await fetch('/v1/models/select',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:choice})})
        const data=await response.json();if(!response.ok)throw new Error(data.error??'Could not change model')
        setSelected(data.selected);setLoading(true)
      } catch(error) {setError(error instanceof Error?error.message:'Could not change model')} finally {setSaving(false)}
    }}>{saving||loading?'Loading…':'Use model'}</button></> : <p className="small muted">{ready?'No local models installed.':'Checking models…'}</p>}
    {ready&&!models.length&&!error&&<p className="small muted">Install a model in Ollama, then refresh.</p>}
    <button className="outline-button" disabled={saving||loading} onClick={()=>void refresh()}>Refresh</button>
    {error&&<p role="alert" className="small">{error}</p>}
  </div>
}

function MemberView({ m, s, onThread, onEditProfile }: { m: Member; s: State; onThread: (id: string) => void; onEditProfile?:()=>void }) {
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
                {m.kind === 'node' ? 'Device' : m.kind === 'bot' ? 'Coordinator' : 'Person'} · {m.detail??statusText(m)}{m.model&&<> · {m.model}</>}
              </p>
            </div>
            {onEditProfile&&<button className="outline-button" onClick={onEditProfile}>Edit profile</button>}
            {m.battery != null && <Battery v={m.battery} />}
          </div>
          {m.kind==='bot'&&<CoordinatorModel/>}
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

type BoardTask = {id:string;thread_id:string;text:string;state:string;result:string|null;reason:string|null}
function useBoardTasks() {
  const [tasks,setTasks] = useState<BoardTask[]>([])
  const [unavailable,setUnavailable] = useState(false)
  useEffect(()=>{
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const refresh = async()=>{
      try {
        const response = await fetch('/v1/board/tasks',{signal:abort.signal})
        if(!response.ok) throw new Error('Task board unavailable')
        const data = await response.json()
        setTasks(data.tasks)
        setUnavailable(false)
      } catch { if(!abort.signal.aborted) setUnavailable(true) }
      if(!abort.signal.aborted) timer=setTimeout(refresh,1500)
    }
    void refresh()
    return ()=>{abort.abort();clearTimeout(timer)}
  },[])
  return {tasks,unavailable}
}
function TaskStatus({threadId}: {threadId:string}) {
  const {tasks,unavailable} = useBoardTasks()
  const task = tasks.filter(t=>t.thread_id===threadId).at(-1)
  if(unavailable) return <div className="col board-task-state" role="status">Task status unavailable</div>
  if(!task) return null
  const labels: Record<string,string> = {ready:'Waiting',claimed:'neural is working',completed:'Completed',failed:'Failed',waiting:'Waiting',blocked:'Needs attention',canceled:'Canceled'}
  return <div className="col board-task-state" data-state={task.state} role="status">{labels[task.state]??task.state}</div>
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
      <TaskStatus threadId={t.thread_id}/>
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
      <Composer draftKey={t.thread_id} disabled={!s.connected} placeholder={withBot || t.messages.length === 0 ? 'Message neural…' : 'Message @neural…'} onSend={onSend} />
    </section>
  )
}

/* ───────────── Pieces ───────────── */

function Avatar({ m, size = 28 }: { m?: Member; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.5 }}>
      <RobotAvatar seed={m?.kind==='human'?m.avatar:m?.id??'unknown'} robot={m?.kind === 'bot' || m?.kind === 'node'}/>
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
            {p.toLowerCase()==='@neuralos' ? '@neural' : p}
          </span>
        ) : (
          p
        ),
      )}
    </>
  )
}

const imgSrc = (b64: string) => `data:${b64.startsWith('PHN2') ? 'image/svg+xml' : 'image/jpeg'};base64,${b64}`

function CaptureImage({b64,url,caption}: {b64?:string;url?:string;caption:string}) {
  const [expired,setExpired]=useState(false)
  const src=b64?imgSrc(b64):url?.startsWith('/v1/captures/')?url:undefined
  if(expired||!src)return <div className="capture-expired">Capture unavailable or expired</div>
  return <img src={src} alt={caption} onError={()=>setExpired(true)}/>
}

function Message({ m, s, onMember }: { m: ChatMessage; s: State; onMember: (id: string) => void }) {
  const a = s.members[m.author_id]
  const reactions = s.reactions[m.message_id] ?? []
  const [picker, setPicker] = useState(false)
  const emojis = [...new Set(reactions.map((r) => r.emoji))]
  const toggle = (emoji: string) => {
    source.react?.(m.message_id, emoji)
  }
  return (
    <div className={`msg ${a?.kind === 'human' ? 'from-user' : 'from-agent'} ${m.meta.to ? 'orch' : ''} ${m.meta.alert ? 'alert' : ''}`} data-testid={m.meta.alert ? 'alert-msg' : m.meta.to ? 'orch-msg' : undefined}>
      <button className="avatar-btn" disabled={!a} onClick={() => onMember(m.author_id)} aria-label={`View ${a ? memberName(a) : m.author_id==='neuralos'?'neural':m.author_id==='fior'?'You':m.author_id}`}>
        <Avatar m={a} />
      </button>
      <div className="msg-main">
        <div className="msg-head">
          <button className="name-btn strong" disabled={!a} onClick={() => onMember(m.author_id)}>
            {a ? memberName(a) : m.author_id==='neuralos'?'neural':m.author_id==='fior'?'You':m.author_id}
          </button>
          {m.meta.to && (
            <>
              <span className="muted">→</span>
              <button className="name-btn" onClick={() => onMember(m.meta.to!)}>
                {s.members[m.meta.to] ? memberName(s.members[m.meta.to]) : m.meta.to}
              </button>
            </>
          )}
          {a && a.kind !== 'human' && <span className="badge subtle">{a.kind === 'bot' ? 'bot' : 'node'}</span>}
          {m.meta.alert && <span className="badge alert">alert</span>}
          {m.meta.latency_ms != null && <span className="muted small mono">{m.meta.latency_ms} ms</span>}
        </div>
        <div className={`msg-text ${m.meta.pending && m.text === 'pensando…' ? 'pending' : ''} ${m.meta.error ? 'error' : ''}`}>
          <Rich text={m.text} />
        </div>
        {m.attachments.map((at, i) => (
          <figure key={i} className="attachment">
            <CaptureImage b64={at.b64} url={at.url} caption={at.caption}/>
            <figcaption className="mono small muted">{at.caption}{at.timestamp_ms ? ` · ${new Date(at.timestamp_ms).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})}` : ''}</figcaption>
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

/** Borradores por hilo: cambiar de hilo no pierde lo que estabas escribiendo. */
const drafts = new Map<string, string>()

function Composer({ placeholder, onSend, disabled, draftKey = '#workspace' }: { placeholder: string; onSend: (t: string) => void; disabled?: boolean; draftKey?: string }) {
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
        <input value={v} onChange={(e) => setV(e.target.value)} disabled={disabled} placeholder={disabled ? 'Connecting to coordinator…' : placeholder} />
        <button type="submit" aria-label="Send message" className="btn" disabled={disabled || !v.trim()}>
          <span>Send</span><kbd>↑</kbd>
        </button>
      </div>
    </form>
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
      <input data-testid="title-input" className="title-input" autoFocus value={edit} maxLength={80} onChange={(e) => setEdit(e.target.value)} onBlur={save}
        onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEdit(null) }} />
    )
  return (
    <button data-testid="thread-title" className="title-btn" title="Rename conversation" onClick={() => setEdit(t.title)}>
      {t.title ? <Rich text={t.title.replace(/@neuralos\s*/gi, '')} /> : <span className="muted">New conversation</span>} <span className="muted small">✎</span>
    </button>
  )
}

/* ───────────── Alertas en vivo ───────────── */

function Toasts({ s, onThread }: { s: State; onThread: (id: string) => void }) {
  const [gone, setGone] = useState<Set<string>>(new Set())
  const live = s.alerts.filter((w) => !gone.has(w.watch_id))
  useEffect(() => {
    if (!live.length) return
    const ids = live.map((w) => w.watch_id)
    const t = setTimeout(() => setGone((g) => new Set([...g, ...ids])), 12_000)
    return () => clearTimeout(t)
  }, [live.length]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!live.length) return null
  const close = (w: Watch) => setGone((g) => new Set([...g, w.watch_id]))
  return (
    <div className="toasts" role="status">
      {live.map((w) => (
        <div key={w.watch_id} className="toast" data-testid="toast">
          <button className="toast-main" onClick={() => { onThread(w.thread_id); close(w) }}>
            <span className="strong">Vi {w.label_es ?? w.label}</span>
            <span className="muted small">{memberName(s.members[w.fired_by ?? ''])} · {w.label} {Math.round((w.confidence ?? 0) * 100)}%</span>
          </button>
          <button className="toast-x" aria-label="Close" onClick={() => close(w)}>×</button>
        </div>
      ))}
    </div>
  )
}

/* ───────────── Harness de IA local (Overview) ───────────── */

type HarnessInfo = {
  model: string; ollama_url: string; warmup_ms: number | null; warmup_ok: boolean | null; last_ttft_ms: number | null; last_total_ms: number | null
  last_ok_ts: number | null; last_error: string | null; last_error_ts: number | null; last_intent: { intent: string; label: string | null; source: string; ms: number } | null
  nodes: { id: string; name: string; status: string; last_report: number | null; objects: { label: string; confidence: number }[] }[]
  watches: { active: number; fired: number }; threads: number; events: number
}

function usePoll<T>(url: string, ms = 2000) {
  const [data, setData] = useState<T | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      try {
        const r = await fetch(url, { signal: abort.signal })
        if (!r.ok) throw new Error(String(r.status))
        setData(await r.json())
        setErr(false)
      } catch { if (!abort.signal.aborted) setErr(true) }
      if (!abort.signal.aborted) timer = setTimeout(tick, ms)
    }
    void tick()
    return () => { abort.abort(); clearTimeout(timer) }
  }, [url, ms])
  return { data, err }
}

function Harness({ s }: { s: State }) {
  const { data: h, err } = usePoll<HarnessInfo>('/v1/harness')
  const { tasks } = useBoardTasks()
  const ago = (ts: number | null) => (ts ? `${Math.max(0, Math.round((Date.now() - ts) / 1000))} s ago` : '—')
  const ollamaOk = h && (h.last_ok_ts ?? 0) >= (h.last_error_ts ?? 0) && h.warmup_ok !== false
  return (
    <div data-testid="harness">
      <h2 className="section-heading">Local AI harness</h2>
      {err && <p className="small muted">Harness unavailable</p>}
      {h && (
        <div className="harness-grid">
          <div className="card">
            <div className="metric-label">Model</div>
            <div className="mono">{h.model}</div>
            <div className="small muted mono">{h.ollama_url}</div>
            <div className="small"><span className={`dot ${ollamaOk ? 'online' : 'stale'}`} /> {ollamaOk ? 'Ollama ok' : `Ollama error: ${h.last_error ?? 'warm-up failed'}`}</div>
            <div className="small muted">warm-up {h.warmup_ms ?? '—'} ms · TTFT {h.last_ttft_ms ?? '—'} ms · total {h.last_total_ms ?? '—'} ms</div>
            {h.last_intent && <div className="small muted">last intent: {h.last_intent.intent}{h.last_intent.label ? ` · ${h.last_intent.label}` : ''} ({h.last_intent.source}, {h.last_intent.ms} ms)</div>}
          </div>
          <div className="card">
            <div className="metric-label">Nodes & reports</div>
            {!h.nodes.length && <div className="small muted">No nodes registered</div>}
            {h.nodes.map((n) => (
              <div key={n.id} className="small">
                <span className={`dot ${n.status}`} /> <span className="strong">{n.name}</span> <span className="muted">{statusText({ ...(s.members[n.id] ?? ({} as Member)), status: n.status as Member['status'], last_report: n.last_report })}</span>
                <div className="mono small muted">{n.objects.map((o) => `${o.label} ${Math.round(o.confidence * 100)}%`).join(', ') || 'no objects'} · {ago(n.last_report)}</div>
              </div>
            ))}
          </div>
          <div className="card">
            <div className="metric-label">Alerts</div>
            <div className="small">{h.watches.active} active · {h.watches.fired} triggered</div>
            <div className="small muted">{h.threads} conversations · {h.events} events in SQLite</div>
          </div>
          <div className="card">
            <div className="metric-label">Board tasks</div>
            {!tasks.length && <div className="small muted">No tasks yet</div>}
            {tasks.slice(-6).reverse().map((t) => (
              <div key={t.id} className="small board-row" data-state={t.state}>
                <span className="mono muted">{t.state}</span> {t.text.replace(/@neuralos\s*/gi, '').slice(0, 60)}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
