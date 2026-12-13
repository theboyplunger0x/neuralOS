// Persistencia en SQLite (node:sqlite, sin dependencias): server/data/neuralos.db
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export function openDb(file) {
  mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS threads (
      thread_id TEXT PRIMARY KEY, title TEXT NOT NULL, label TEXT, created_ts INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS messages (
      message_id TEXT PRIMARY KEY, thread_id TEXT NOT NULL REFERENCES threads(thread_id),
      author_id TEXT NOT NULL, text TEXT NOT NULL, mentions TEXT NOT NULL DEFAULT '[]',
      attachments TEXT NOT NULL DEFAULT '[]', meta TEXT NOT NULL DEFAULT '{}', ts INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS messages_thread ON messages(thread_id, ts);
    CREATE TABLE IF NOT EXISTS reactions (
      message_id TEXT NOT NULL, emoji TEXT NOT NULL, author_id TEXT NOT NULL, ts INTEGER NOT NULL,
      PRIMARY KEY (message_id, emoji, author_id)
    );
    CREATE TABLE IF NOT EXISTS nodes (
      node_id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, avatar TEXT NOT NULL, slot INTEGER NOT NULL,
      device TEXT, registered_ts INTEGER NOT NULL, last_seen_ts INTEGER, observing INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS heartbeats (
      id INTEGER PRIMARY KEY, node_id TEXT NOT NULL, ts INTEGER NOT NULL, observing INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY, node_id TEXT NOT NULL, member_id TEXT NOT NULL, timestamp_ms INTEGER NOT NULL,
      received_ms INTEGER NOT NULL, inference_ms REAL NOT NULL, image_width INTEGER NOT NULL,
      image_height INTEGER NOT NULL, objects TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS reports_member ON reports(member_id, received_ms);
    CREATE TABLE IF NOT EXISTS watches (
      watch_id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, label TEXT NOT NULL, label_es TEXT, node_id TEXT,
      created_ts INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'active', fired_ts INTEGER, fired_by TEXT, confidence REAL
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, type TEXT NOT NULL, thread_id TEXT, payload TEXT NOT NULL
    );
  `)
  const q = (sql) => db.prepare(sql)
  const s = {
    threadGet: q('SELECT * FROM threads WHERE thread_id = ?'),
    threadIns: q('INSERT OR IGNORE INTO threads (thread_id, title, label, created_ts) VALUES (?, ?, NULL, ?)'),
    threadLabel: q('UPDATE threads SET label = ? WHERE thread_id = ?'),
    threadTitle: q('UPDATE threads SET title = ? WHERE thread_id = ?'),
    threads: q('SELECT * FROM threads ORDER BY created_ts'),
    msgUpsert: q(`INSERT INTO messages (message_id, thread_id, author_id, text, mentions, attachments, meta, ts)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(message_id) DO UPDATE SET text = excluded.text, mentions = excluded.mentions,
        attachments = excluded.attachments, meta = excluded.meta`),
    msgsOf: q('SELECT * FROM messages WHERE thread_id = ? ORDER BY ts, rowid'),
    msgsAll: q('SELECT * FROM messages ORDER BY ts, rowid'),
    msgExists: q('SELECT 1 FROM messages WHERE message_id = ?'),
    reactHas: q('SELECT 1 FROM reactions WHERE message_id = ? AND emoji = ? AND author_id = ?'),
    reactIns: q('INSERT OR IGNORE INTO reactions (message_id, emoji, author_id, ts) VALUES (?, ?, ?, ?)'),
    reactDel: q('DELETE FROM reactions WHERE message_id = ? AND emoji = ? AND author_id = ?'),
    reactions: q('SELECT message_id, emoji, author_id FROM reactions ORDER BY ts'),
    nodes: q('SELECT * FROM nodes ORDER BY slot'),
    nodeIns: q('INSERT INTO nodes (node_id, name, avatar, slot, device, registered_ts, last_seen_ts) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    nodeSeen: q('UPDATE nodes SET device = COALESCE(?, device), last_seen_ts = ?, observing = ? WHERE node_id = ?'),
    hbIns: q('INSERT INTO heartbeats (node_id, ts, observing) VALUES (?, ?, ?)'),
    repIns: q(`INSERT INTO reports (node_id, member_id, timestamp_ms, received_ms, inference_ms, image_width, image_height, objects)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
    repLatest: q(`SELECT r.* FROM reports r JOIN (SELECT member_id, MAX(id) id FROM reports GROUP BY member_id) l ON r.id = l.id`),
    watchIns: q('INSERT INTO watches (watch_id, thread_id, label, label_es, node_id, created_ts) VALUES (?, ?, ?, ?, ?, ?)'),
    watchFire: q("UPDATE watches SET state = 'fired', fired_ts = ?, fired_by = ?, confidence = ? WHERE watch_id = ? AND state = 'active'"),
    watchGet: q('SELECT * FROM watches WHERE watch_id = ?'),
    watches: q('SELECT * FROM watches ORDER BY created_ts'),
    evIns: q('INSERT INTO events (ts, type, thread_id, payload) VALUES (?, ?, ?, ?)'),
    evCount: q('SELECT COUNT(*) n FROM events'),
  }
  const rowToMsg = (r) => ({
    message_id: r.message_id, thread_id: r.thread_id, author_id: r.author_id, text: r.text,
    mentions: JSON.parse(r.mentions), attachments: JSON.parse(r.attachments), meta: JSON.parse(r.meta),
  })
  const rowToReport = (r) => ({
    member_id: r.member_id, timestamp_ms: r.timestamp_ms, received_ms: r.received_ms, inference_ms: r.inference_ms,
    image_width: r.image_width, image_height: r.image_height, objects: JSON.parse(r.objects),
  })

  return {
    logEvent: (e) => s.evIns.run(e.ts, e.type, e.thread_id ?? e.payload?.thread_id ?? null, JSON.stringify(e.payload)),
    eventCount: () => s.evCount.get().n,
    hasThread: (id) => !!s.threadGet.get(id),
    thread: (id) => { const t = s.threadGet.get(id); return t ? { ...t } : null },
    createThread: (id, title, ts) => s.threadIns.run(id, title, ts),
    saveMessage(m, ts) {
      s.threadIns.run(m.thread_id, m.text, ts)
      s.msgUpsert.run(m.message_id, m.thread_id, m.author_id, m.text, JSON.stringify(m.mentions), JSON.stringify(m.attachments), JSON.stringify(m.meta), ts)
    },
    setLabel: (thread_id, label) => s.threadLabel.run(label, thread_id),
    setTitle: (thread_id, title) => s.threadTitle.run(title, thread_id),
    messages: (thread_id) => s.msgsOf.all(thread_id).map(rowToMsg),
    messageExists: (id) => !!s.msgExists.get(id),
    threads() {
      const byThread = new Map()
      for (const r of s.msgsAll.all()) {
        const list = byThread.get(r.thread_id) ?? []
        list.push(rowToMsg(r))
        byThread.set(r.thread_id, list)
      }
      return s.threads.all().map((t) => ({ thread_id: t.thread_id, title: t.title, ...(t.label ? { label: t.label } : {}), created_ts: t.created_ts, messages: byThread.get(t.thread_id) ?? [] }))
    },
    /** Alterna la reacción; devuelve true si quedó puesta. */
    toggleReaction(message_id, emoji, author_id, ts) {
      if (s.reactHas.get(message_id, emoji, author_id)) {
        s.reactDel.run(message_id, emoji, author_id)
        return false
      }
      s.reactIns.run(message_id, emoji, author_id, ts)
      return true
    },
    addReaction: (message_id, emoji, author_id, ts) => s.reactIns.run(message_id, emoji, author_id, ts),
    reactions: () => s.reactions.all().map((r) => ({ ...r })),
    nodes: () => s.nodes.all().map((r) => ({ ...r })),
    insertNode: (n) => s.nodeIns.run(n.node_id, n.name, n.avatar, n.slot, n.device, n.registered_ts, n.registered_ts),
    nodeSeen: (node_id, device, ts, observing) => s.nodeSeen.run(device ?? null, ts, observing ? 1 : 0, node_id),
    heartbeat: (node_id, ts, observing) => s.hbIns.run(node_id, ts, observing ? 1 : 0),
    saveReport: (node_id, r) => s.repIns.run(node_id, r.member_id, r.timestamp_ms, r.received_ms, r.inference_ms, r.image_width, r.image_height, JSON.stringify(r.objects)),
    addWatch(w) {
      s.watchIns.run(w.watch_id, w.thread_id, w.label, w.label_es ?? null, w.node_id ?? null, w.created_ts)
      return { ...s.watchGet.get(w.watch_id) }
    },
    /** Marca la vigilancia como disparada; null si ya lo estaba (una alerta por vigilancia). */
    fireWatch(watch_id, ts, by, confidence) {
      if (!s.watchFire.run(ts, by, confidence, watch_id).changes) return null
      return { ...s.watchGet.get(watch_id) }
    },
    watches: () => s.watches.all().map((r) => ({ ...r })),
    latestReports: () => s.repLatest.all().map(rowToReport),
  }
}
