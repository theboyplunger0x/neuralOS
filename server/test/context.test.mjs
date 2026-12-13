import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildHistory, stateSummary, coordinatorPrompt, MAX_MSGS, MAX_HISTORY_CHARS } from '../context.mjs'

const M = (i, o = {}) => ({ message_id: `m${i}`, thread_id: 't1', author_id: i % 2 ? 'neuralos' : 'fior', text: `msg ${i}`, meta: {}, ...o })

test('últimos 20 del hilo, sin pensando/errores/en curso, roles correctos', () => {
  const msgs = Array.from({ length: 30 }, (_, i) => M(i))
  msgs.push(M(30, { author_id: 'neuralos', text: 'pensando…', meta: { pending: true } }))
  msgs.push(M(31, { author_id: 'neuralos', text: '⚠️ No pude responder', meta: { error: true } }))
  msgs.push(M(32, { thread_id: 't2', text: 'de otro hilo' }))
  const h = buildHistory(msgs, { thread_id: 't1', skip: 'm29' })
  assert.equal(h.length, MAX_MSGS)
  assert.equal(h.at(-1).content, 'msg 28')
  assert.equal(h[0].content, 'msg 9')
  assert.ok(h.every((x) => !/pensando|No pude|otro hilo/.test(x.content)))
  assert.equal(h.find((x) => x.content === 'msg 28').role, 'user')
  assert.equal(h.find((x) => x.content === 'msg 27').role, 'assistant')
})

test('mensajes de nodos con nombre y destinatario; recorte por tamaño', () => {
  const h = buildHistory([M(0, { author_id: 'cam1', text: 'ok, vigilando backpack', meta: { to: 'neuralos' } })], { names: { cam1: 'Seeker', neuralos: 'neuralos' } })
  assert.deepEqual(h, [{ role: 'user', content: 'Seeker → neuralos: ok, vigilando backpack' }])
  const big = Array.from({ length: 20 }, (_, i) => M(i, { text: 'x'.repeat(1000) }))
  const hb = buildHistory(big)
  assert.ok(hb.every((x) => x.content.length <= 280))
  assert.ok(hb.reduce((a, x) => a + x.content.length, 0) <= MAX_HISTORY_CHARS)
})

test('resumen de estado: nodos, reportes, vigilancias solo de este hilo', () => {
  const s = stateSummary({
    thread_id: 't1',
    now: 20_000,
    nodes: [{ id: 'cam1', name: 'Seeker', status: 'online' }, { id: 'cam2', name: 'Moto', status: 'offline' }],
    reports: { cam1: { received_ms: 18_000, objects: [{ label: 'cup', confidence: 0.6 }, { label: 'person', confidence: 0.9 }] } },
    watches: [{ thread_id: 't1', label: 'backpack', state: 'fired', fired_by: 'cam1', confidence: 0.82 }, { thread_id: 't2', label: 'bottle', state: 'active' }],
  })
  assert.match(s, /cámara Seeker \[online\]: ve person 90%, cup 60% \(hace 2 s\)/)
  assert.match(s, /Moto \[offline\]: último reporte: sin reportes/)
  assert.match(s, /backpack: disparada por Seeker \(82%\)/)
  assert.doesNotMatch(s, /bottle/)
  assert.match(stateSummary({ thread_id: 't1' }), /ninguna registrada/)
})

test('sin señal: nodo vivo sin reportes recientes se marca y el prompt lo dice', () => {
  const s = stateSummary({ thread_id: 't1', now: 100_000, nodes: [{ id: 'cam1', name: 'Seeker', status: 'stale' }], reports: { cam1: { received_ms: 10_000, objects: [{ label: 'cup', confidence: 0.9 }] } } })
  assert.match(s, /Seeker \[SIN SEÑAL\]: último reporte: cup 90% \(hace 90 s, viejo\)/)
})

test('system prompt: neuralOS es el coordinador, no habla como nodo ni inventa', () => {
  const p = coordinatorPrompt(['Seeker'], '- cámara Seeker [online]: ve cup 70%')
  assert.match(p, /^Sos neuralOS, el coordinador/)
  assert.match(p, /vos NO sos una cámara/)
  assert.match(p, /Nunca digas "soy Seeker"/)
  assert.match(p, /SOLO de los reportes/)
  assert.match(p, /ve cup 70%/)
})
