import { LocalModelSource } from './localModel'
import { envelope, uid, type ChatPost, type DataSource, type SourceEvent } from './protocol'

/**
 * Fuente real: WebSocket al coordinador (server/) por el proxy de Vite (/ws → localhost:8787).
 * Si el server no contesta, cae al modo local (mock + /ollama directo) con un aviso global,
 * y sigue reintentando: cuando el server vuelve, su ui.snapshot reemplaza el estado.
 */
export class AutoSource implements DataSource {
  private ws: WebSocket | null = null
  private local: LocalModelSource | null = null
  private stopLocal: (() => void) | null = null
  private emit: (e: SourceEvent) => void = () => {}
  private retry = 0
  private closed = false
  private online = false

  get coordinatorUrl() {
    return this.online ? `${location.host}/ws` : 'modo local'
  }

  connect(onEvent: (e: SourceEvent) => void) {
    this.emit = onEvent
    this.closed = false
    this.open()
    return () => {
      this.closed = true
      clearTimeout(this.retry)
      this.ws?.close()
      this.stopLocal?.()
    }
  }

  private notice(text: string) {
    this.emit(envelope('ui.notice', { thread_id: '*', text }, 'ui'))
  }

  private open() {
    if (this.closed) return
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    let ws: WebSocket
    try {
      ws = new WebSocket(`${proto}://${location.host}/ws`)
    } catch {
      return this.fail()
    }
    this.ws = ws
    let gotSnapshot = false
    const giveUp = window.setTimeout(() => !gotSnapshot && ws.close(), 3000)
    ws.onmessage = (m) => {
      let e: SourceEvent
      try {
        e = JSON.parse(String(m.data))
      } catch {
        return
      }
      if (e.type === 'ui.snapshot' && !gotSnapshot) {
        gotSnapshot = true
        clearTimeout(giveUp)
        this.online = true
        this.stopLocal?.()
        this.stopLocal = null
        this.local = null
        this.notice('')
      }
      this.emit(e)
    }
    ws.onclose = () => {
      clearTimeout(giveUp)
      if (this.ws === ws) this.ws = null
      this.fail(gotSnapshot)
    }
  }

  private fail(wasOnline = false) {
    if (this.closed) return
    this.online = false
    if (!this.local) {
      this.local = new LocalModelSource()
      this.stopLocal = this.local.connect(this.emit)
    }
    this.notice(wasOnline ? 'se cayó el servidor: modo local (mock + /ollama directo), reintentando…' : 'servidor offline: modo local (mock + /ollama directo), sin persistencia')
    this.retry = window.setTimeout(() => this.open(), 5000)
  }

  post(p: ChatPost) {
    if (this.ws?.readyState === WebSocket.OPEN && this.online) {
      this.ws.send(JSON.stringify({ v: 1, type: 'chat.post', id: uid('msg'), ts: Date.now(), from: 'ui', thread_id: p.thread_id, payload: p }))
    } else if (this.local) {
      this.local.post(p)
    } else {
      this.notice('sin conexión: el mensaje no se pudo enviar')
    }
  }
}
