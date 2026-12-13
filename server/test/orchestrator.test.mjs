import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseIntent, fallbackIntent, dictLabel, WatchMatcher, describeReport, visibleIn } from '../orchestrator.mjs'

test('diccionario es→COCO', () => {
  assert.equal(dictLabel('avisame cuando veas una mochila'), 'backpack')
  assert.equal(dictLabel('¿hay algún celular?'), 'cell phone')
  assert.equal(dictLabel('dos tazas'), 'cup')
  assert.equal(dictLabel('una botella'), 'bottle')
  assert.equal(dictLabel('una persona'), 'person')
  assert.equal(dictLabel('a cell phone please'), 'cell phone')
  assert.equal(dictLabel('hola'), null)
})

test('fallback sin Ollama', async () => {
  assert.deepEqual(await parseIntent('@neuralos avisame cuando veas una mochila', null), { intent: 'watch', label: 'backpack', source: 'dict' })
  assert.equal((await parseIntent('Avisame si aparece un celular', null)).label, 'cell phone')
  assert.equal((await parseIntent('¿qué ves?', null)).intent, 'ask')
  assert.deepEqual(await parseIntent('¿hay alguien?', null), { intent: 'ask', label: 'person', source: 'dict' })
  assert.equal((await parseIntent('hola, cómo andás', null)).intent, 'chat')
  assert.equal(fallbackIntent('avisame cuando pase algo').intent, 'chat') // watch sin objeto → chat
})

test('buscar / dónde está / ¿ves…? con nodos conectados → ask con label (prueba real fx-server)', async () => {
  const never = async () => { throw new Error('no debería llamar a Ollama') }
  const o = { hasNodes: true }
  assert.deepEqual(await parseIntent('holaa, estoy buscando mi taza de cafe', never, 5000, o), { intent: 'ask', label: 'cup', source: 'dict' })
  assert.deepEqual(await parseIntent('estoy buscando mi taza', never, 5000, o), { intent: 'ask', label: 'cup', source: 'dict' })
  assert.deepEqual(await parseIntent('dónde está mi mochila', never, 5000, o), { intent: 'ask', label: 'backpack', source: 'dict' })
  assert.deepEqual(await parseIntent('ves un celular?', never, 5000, o), { intent: 'ask', label: 'cell phone', source: 'dict' })
  assert.deepEqual(await parseIntent('mi botella', never, 5000, o), { intent: 'ask', label: 'bottle', source: 'dict' }) // objeto + nodos ≠ chat
  assert.equal((await parseIntent('mi botella', null)).intent, 'chat') // sin nodos sí puede ser chat
  const chat = async () => '{"intent":"chat","label":"cup"}'
  assert.equal((await parseIntent('che, lo del cafecito', chat, 5000, o)).intent, 'ask') // Ollama con label + nodos ≠ chat
})

test('Ollama válido, con basura, lento o con label no COCO', async () => {
  const ok = async () => '{"intent":"watch","label":"backpack"}'
  assert.deepEqual(await parseIntent('avisame cuando veas una mochila', ok), { intent: 'watch', label: 'backpack', source: 'dict' }) // diccionario antes que Ollama
  assert.equal((await parseIntent('guardá esto en memoria', async () => '{"intent":"chat","label":null}')).source, 'ollama') // ambiguo → Ollama
  const es = async () => ({ intent: 'watch', label: 'taza' }) // label en español → diccionario
  assert.equal((await parseIntent('vigilá eso', es)).label, 'cup')
  const junk = async () => 'no es json'
  assert.equal((await parseIntent('avisame cuando veas una botella', junk)).source, 'dict')
  const slow = () => new Promise((r) => setTimeout(() => r('{"intent":"chat","label":null}'), 200))
  assert.deepEqual(await parseIntent('avisame cuando veas una botella', slow, 50), { intent: 'watch', label: 'bottle', source: 'dict' })
  const err = async () => { throw new Error('fetch failed') }
  assert.equal((await parseIntent('¿qué ves?', err)).intent, 'ask')
  const wrong = async () => '{"intent":"chat","label":null}' // Ollama dice chat pero el patrón es claro
  assert.equal((await parseIntent('avisame cuando veas un celular', wrong)).intent, 'watch')
  const ask = async () => '{"intent":"ask","label":"cell phone"}' // visto en vivo con qwen3.5:2b
  assert.equal((await parseIntent('avisame cuando veas un celular', ask)).intent, 'watch')
  const bogus = async () => '{"intent":"watch","label":"unicorn"}'
  assert.equal((await parseIntent('avisame del unicornio', bogus)).intent, 'chat')
})

const W = (o = {}) => ({ watch_id: 'w1', label: 'backpack', state: 'active', node_id: null, ...o })
const det = (label, confidence) => ({ label, confidence, box: [] })

test('matching: 2 reportes seguidos ≥ 0.5', () => {
  const m = new WatchMatcher()
  const ws = [W()]
  assert.equal(m.onReport('cam1', [det('backpack', 0.8)], ws).length, 0)
  const f = m.onReport('cam1', [det('backpack', 0.82), det('person', 0.9)], ws)
  assert.equal(f.length, 1)
  assert.equal(f[0].confidence, 0.82)
})

test('matching: baja confianza, racha cortada, otro nodo, disparada', () => {
  const m = new WatchMatcher()
  assert.equal(m.onReport('cam1', [det('backpack', 0.49)], [W()]).length + m.onReport('cam1', [det('backpack', 0.49)], [W()]).length, 0)
  m.onReport('cam1', [det('backpack', 0.9)], [W()])
  m.onReport('cam1', [det('person', 0.9)], [W()]) // corta la racha
  assert.equal(m.onReport('cam1', [det('backpack', 0.9)], [W()]).length, 0)
  m.onReport('cam1', [det('backpack', 0.9)], [W({ watch_id: 'w2' })])
  assert.equal(m.onReport('cam2', [det('backpack', 0.9)], [W({ watch_id: 'w2' })]).length, 0) // racha por nodo
  const pinned = [W({ watch_id: 'w3', node_id: 'cam2' })]
  m.onReport('cam1', [det('backpack', 0.9)], pinned)
  assert.equal(m.onReport('cam1', [det('backpack', 0.9)], pinned).length, 0) // otra cámara
  const fired = [W({ watch_id: 'w4', state: 'fired' })]
  m.onReport('cam1', [det('backpack', 0.9)], fired)
  assert.equal(m.onReport('cam1', [det('backpack', 0.9)], fired).length, 0)
})

test('respuesta del nodo a "¿qué ves?"', () => {
  const r = { received_ms: 10_000, timestamp_ms: 10_000, objects: [det('cup', 0.6), det('person', 0.91)] }
  assert.deepEqual(describeReport(r, 12_000), { fresh: true, text: 'veo person (91%), cup (60%) · reporte de hace 2 s.' })
  assert.equal(describeReport(r, 25_000).fresh, false)
  assert.match(describeReport(r, 25_000).text, /últimos 10 s/)
  assert.equal(describeReport(null, 0).fresh, false)
})

test('visibleIn: solo reportes frescos con conf ≥ 0.5', () => {
  const r = { received_ms: 10_000, objects: [det('cup', 0.7), det('bottle', 0.3)] }
  assert.equal(visibleIn(r, 'cup', 12_000), 0.7)
  assert.equal(visibleIn(r, 'bottle', 12_000), null)
  assert.equal(visibleIn(r, 'cup', 25_000), null) // viejo: sin señal
  assert.equal(visibleIn(null, 'cup', 0), null)
})


test('programming requests containing camera labels never query nodes or create watches', async () => {
  const never = () => { throw new Error('camera classifier must not run') }
  for (const text of [
    '@neural Write a Python function called summarize_reports(reports). Count reports containing "person" for each device.',
    'Create a function that returns "watch person" and include three tests.',
    'Escribí una función Python que cuente reportes de persona y mochila',
    'Generá código que diga "avisame cuando veas una persona"',
    'Explain this Python function: find_person(reports)',
  ]) {
    assert.deepEqual(await parseIntent(text, never, 100, { hasNodes: true }), { intent: 'chat', label: null, source: 'dict' })
  }
  assert.equal((await parseIntent('avisame cuando veas una persona', never, 100, {hasNodes:true})).intent, 'watch')
  assert.equal((await parseIntent('¿hay una persona?', never, 100, {hasNodes:true})).intent, 'ask')
})
