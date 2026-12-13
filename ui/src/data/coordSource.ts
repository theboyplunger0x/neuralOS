import { envelope, uid, type ChatPost, type DataSource, type SourceEvent } from './protocol'

/**
 * Única fuente de datos: WebSocket al coordinador (server/) por el proxy de Vite (/ws → 127.0.0.1:8797).
 * Sin mocks: si el coordinador no está, la UI muestra "coordinador desconectado" y reintenta cada 2 s.
 */
export class CoordSource implements DataSource {
  private ws: WebSocket | null = null
  private emit: (e: SourceEvent) => void = () => {}
  private retry = 0
  private closed = false
  private online = false

  get coordinatorUrl() {
    return `${location.host}/ws`
  }

  connect(onEvent: (e: SourceEvent) => void) {
    this.emit = onEvent
    this.closed = false
    this.open()
    return () => {
      this.closed = true
      clearTimeout(this.retry)
      this.ws?.close()
    }
  }

  private status(online: boolean, text = '') {
    this.online = online
    this.emit(envelope('ui.notice', { thread_id: '*', text, online }, 'ui'))
  }

  private open() {
    if (this.closed) return
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    let ws: WebSocket
    try {
      ws = new WebSocket(`${proto}://${location.host}/ws`)
    } catch {
      return this.down()
    }
    this.ws = ws
    let ready = false
    const giveUp = window.setTimeout(() => !ready && ws.close(), 4000)
    ws.onmessage = (m) => {
      let e: SourceEvent
      try {
        e = JSON.parse(String(m.data))
      } catch {
        return
      }
      if (e.type === 'ui.snapshot' && !ready) {
        ready = true
        clearTimeout(giveUp)
        this.status(true)
      }
      this.emit(e)
    }
    ws.onclose = () => {
      clearTimeout(giveUp)
      if (this.ws === ws) this.ws = null
      this.down()
    }
  }

  private down() {
    if (this.closed) return
    this.status(false, 'coordinador desconectado · reintentando…')
    clearTimeout(this.retry)
    this.retry = window.setTimeout(() => this.open(), 2000)
  }

  private send(type: string, payload: unknown, thread_id?: string) {
    if (!(this.ws?.readyState === WebSocket.OPEN && this.online)) return false
    this.ws.send(JSON.stringify({ v: 1, type, id: uid('msg'), ts: Date.now(), from: 'ui', thread_id, payload }))
    return true
  }

  createThread(title?: string) {
    return this.send('thread.create', { title })
  }

  renameThread(thread_id: string, title: string) {
    return this.send('thread.rename', { thread_id, title }, thread_id)
  }

  react(message_id: string, emoji: string) {
    return this.send('chat.react', { message_id, emoji })
  }

  post(p: ChatPost) {
    if (!this.send('chat.post', p, p.thread_id)) this.status(false, 'coordinador desconectado: el mensaje no se envió')
  }
}
