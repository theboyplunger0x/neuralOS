# neuralOS · coordinador (server/)

Node + `ws`, un proceso. Corre en esta máquina en `0.0.0.0:8788` (el 8787 del spec lo ocupa otro contenedor acá; cambiar con `PORT`).

```bash
cd server && npm i && npm start          # o: tmux new -d -s neuralos-server 'npm start'
```

- **Persistencia:** `server/data/events.jsonl` (append-only, mensajes finales, labels y reacciones; se reproduce al arrancar) y `server/data/nodes.json` (node_id → camN, estable entre reconexiones). Gitignored. Borrar ambos = chat limpio.
- **UI:** WS `/ui` (alias `/ws`): `ui.snapshot` al conectar (+ `reports`, `reactions`), y broadcast de `chat.message` (streaming = mismo `message_id` actualizado), `member.update`, `node.report`. La UI manda `chat.post`.
- **Respuestas:** en el canal hace falta `@neuralos`; dentro de un hilo con neuralos responde siempre. Primero aparece "pensando…", después los tokens; si Ollama falla, el mensaje dice el error.
- **Ollama:** `OLLAMA_URL` (default `http://100.116.98.70:11434`), `OLLAMA_MODEL` (default `qwen3.5:2b`; 4b está bloqueado), `stream`, `think: false`, `keep_alive: -1`, warm-up al arrancar.
- **APK (Marc):** mismo contrato que `tools/orchestrator.py`: `GET /v1/health`, `POST /v1/nodes/register`, `POST /v1/nodes/heartbeat`, `POST /v1/reports` (Bearer). Cada celu registrado toma el siguiente `camN`; los reportes se ven en la sidebar y en la ficha del miembro, y entran al prompt. Offline tras 15 s sin heartbeat.
- **Celular:** en el APK, URL del orquestador = `http://100.85.104.80:5173` (Tailscale; el dev server de Vite proxea `/v1` y `/ws` a `localhost:8788`).
- WS `/node` del §6: mínimo (`node.hello` → `coord.welcome`, `node.status` → estado/batería/detecciones).

Prototipo para red confiable: registro sin pairing y HTTP sin cifrar. No exponer a internet.
