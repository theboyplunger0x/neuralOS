# neuralOS · coordinador (server/)

Node 22 + `ws`, un proceso, persistencia en SQLite con `node:sqlite` (sin dependencias extra).
Escucha en **127.0.0.1:8797** (`HOST`, `PORT`). El 8787 de este host es de otro proyecto (longtail): no tocarlo.

```bash
cd server && npm i && npm start     # en este host: tmux new -d -s neuralos-server 'npm start'
```

- **DB:** `server/data/neuralos.db` (gitignored): `threads`, `messages`, `reactions`, `nodes`, `heartbeats`,
  `reports`, `events` (log de todo lo que pasa). El `ui.snapshot` se arma desde la DB. Borrar el archivo = arranque limpio.
- **UI:** WS `/ui` (alias `/ws`): `ui.snapshot` al conectar (+ `reports`, `reactions`), broadcast de `chat.message`
  (streaming = mismo `message_id` actualizado), `chat.reaction` (`removed: true` al sacarla), `member.update`, `node.report`.
  La UI manda `chat.post` y `chat.react`.
- **Respuestas:** hilo "General" por defecto donde neuralos responde sin @; en el canal hace falta `@neuralos`;
  dentro de un hilo con neuralos responde siempre. "pensando…" inmediato, después tokens; errores visibles en el mensaje.
- **Ollama:** `OLLAMA_URL` (default `http://100.116.98.70:11434`), `OLLAMA_MODEL` (default `qwen3.5:2b`; 4b bloqueado),
  `stream`, `think: false`, `keep_alive: -1`, warm-up al arrancar.
- **APK:** mismo contrato que `tools/orchestrator.py`: `GET /v1/health`, `POST /v1/nodes/register`,
  `POST /v1/nodes/heartbeat` y `POST /v1/reports` (con `Authorization: Bearer <session_token>`).
  Cada celu toma el siguiente `camN` (estable por `node_id`). Offline tras 15 s sin heartbeat. Si el server
  reinicia, el heartbeat da 401 y el APK se re-registra solo.
- **URL para el APK:** `https://neuralos-demo.taile5a25a.ts.net` (Tailscale Funnel → 127.0.0.1:8797), o por Tailscale
  `http://100.85.104.80:5173` (Vite proxea `/v1` y `/ws` a 8797).
- WS `/node` del §6: mínimo (`node.hello` → `coord.welcome`, `node.status`).

Prototipo: registro sin pairing. Por Funnel solo hace falta exponer `/v1/*` (y `/ws` si se quiere la UI desde afuera).

## Vigilancias, preguntas y contexto (docs/specs.md §11)

- "avisame cuando veas una mochila" → vigilancia `backpack` (tabla `watches`), mensajes `neuralos → Seeker` / `Seeker → neuralos` en el hilo, alerta (🔔 + toast) cuando `/v1/reports` trae el label con conf ≥ 0.5 en 2 reportes seguidos. Una alerta por vigilancia.
- "¿qué ves?" / "¿hay alguien?" → neuralos le pregunta a cada nodo, el nodo responde con su último reporte (o avisa si no reportó en 10 s) y neuralos resume con Ollama (fallback determinístico).
- Intención: `orchestrator.mjs` (Ollama `format: json` + diccionario es→COCO de respaldo). Contexto por hilo: `context.mjs` (últimos 20 mensajes del hilo, sin "pensando…"/errores, + resumen de estado recortado).
- Hilos: WS `thread.create {title?}` / `thread.rename {thread_id,title}` → `thread.update`. Título vacío = primer mensaje.
- Tests: `npm test`. `NEURALOS_DB=/ruta.db` para usar otra base (pruebas).
