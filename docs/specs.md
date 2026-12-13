# neuralOS · specs v1 (hackathon SHIP BA)

> Contrato congelado a las 12:15. Cualquier cambio se avisa en voz alta a Marc/Fior antes de pushear.
> Lo marcado **[supuesto]** no está verificado con el hardware real.

## 1. Arquitectura en una línea

Celulares (nodos) detectan barato en el dispositivo y mandan solo recortes relevantes → la Mac (coordinador) verifica con un VLM local, decide a quién preguntar y escribe en el chat → la UI muestra todo como un hilo de chat. **Nada sale de la red local.**

```
[cam1 APK]──┐                         ┌── Ollama (localhost:11434)
[cam2 APK]──┼── WS ws://<mac>:8787/node ─┤   qwen3-vl (verificación + parseo)
[cam3 APK]──┘                         │
                    Mac: server Node  ├── WS ws://localhost:8787/ui ── UI (browser en la Mac)
                                      └── data/nodes.json, data/map.json
```

Honestidad para el pitch: la inferencia pesada (VLM + orquestador) corre en la Mac. Los celulares corren detección de objetos on-device. Todo dentro del hotspot, sin internet.

## 2. Stack elegido

| Pieza | Elección | Por qué / nota |
|---|---|---|
| Detección en el celular | **MediaPipe Object Detector** (Tasks Vision, modelo EfficientDet-Lite0 COCO) | COCO tiene clase `backpack`. ML Kit Object Detection base solo da 5 categorías gruesas (fashion good, food, home good, place, plant): no sirve para "mochila" sin modelo custom. |
| Color ("verde") | En el celular: hue dominante del bbox (HSV, barato). En la Mac: confirmación del VLM | Evita mandar cada mochila al VLM |
| VLM + orquestador | **Ollama + `qwen3-vl:8b`** (`qwen3-vl:4b` si la Mac tiene ≤16 GB) | Un solo modelo cargado para verificar imágenes Y parsear la pregunta: menos RAM, menos cold start. Alternativa: `qwen2.5vl:7b`, `gemma3:4b`. **[supuesto]** latencia ~2–6 s por imagen en Apple Silicon; medir a las 13:30. |
| Server | Node + `ws` (o Bun), un proceso | Sirve UI estática + WS |
| UI | React (Vite o Next en `dev`), corre en la Mac | Estilo Vercel Board hecho por nosotros: canal, hilos, miembros con avatar/estado, reacciones, labels |
| Transporte | WebSocket JSON sobre el hotspot | Imágenes en base64 dentro del mensaje (recorte ≤640 px, JPEG q70, ~30–80 KB) |

Pre-cargar el modelo antes de la demo: `ollama run qwen3-vl:8b ""` + `OLLAMA_KEEP_ALIVE=-1`.

## 3. Red

- Marc define el hotspot. El APK tiene un campo **"URL del coordinador"** (ej. `ws://192.168.43.10:8787/node`) que se guarda en SharedPreferences. No depender de mDNS.
- La Mac muestra su IP en la UI (header) para tipearla rápido.
- Para el hook "ninguno tiene internet": celulares en **modo avión + WiFi activado** y el hotspot sin datos móviles. **[supuesto]** si el hotspot lo da un celular, apagarle los datos móviles.

## 4. Identidad de nodos (estable entre reconexiones)

- Primer arranque del APK: genera `node_id = UUIDv4` y lo guarda. **Nunca cambia** salvo reinstalar.
- El coordinador mantiene `data/nodes.json`: `node_id → { name: "cam1", avatar, slot }`. El nombre lo asigna la Mac (cam1, cam2, cam3 por orden de primer registro) y lo persiste.
- Reconexión con el mismo `node_id`: se reemplaza el socket viejo, **no** se crea un miembro nuevo, el estado pasa `offline → online` y se reenvían las tareas pendientes de ese nodo.
- Offline: sin mensaje `node.status` por 10 s (o socket cerrado) → `offline` en la UI.

## 5. Sobre (envelope) común

Todo mensaje, en ambas direcciones:

```json
{
  "v": 1,
  "type": "task.result",
  "id": "msg_01HF...",          // único por mensaje (uuid). Sirve para dedupe.
  "ts": 1765637000123,          // epoch ms del emisor
  "from": "node:3f2a...",       // "node:<node_id>" | "coord" | "ui"
  "to": "coord",                // opcional
  "thread_id": "th_42",         // opcional, si pertenece a un hilo
  "payload": { }
}
```

Regla de dedupe: el receptor guarda los últimos 500 `id` y descarta repetidos. Resultados de tareas además se deduplican por `(task_id, node_id, attempt)`.

## 6. Mensajes nodo ⇄ coordinador (`/node`)

### 6.1 `node.hello` (nodo → coord, al conectar)
```json
{ "node_id": "3f2a...", "device": { "model": "Moto G7", "ram_mb": 4096, "android": 11 },
  "capabilities": ["camera", "detect:mediapipe-efficientdet-lite0", "color"],
  "app_version": "0.1.0", "pending_task_ids": [] }
```

### 6.2 `coord.welcome` (coord → nodo)
```json
{ "name": "cam2", "avatar": "🟣", "session_id": "s_9", "config": { "status_interval_ms": 3000, "jpeg_quality": 70, "max_crop_px": 640 } }
```

### 6.3 `node.status` (nodo → coord, cada 3 s; también es el heartbeat)
```json
{ "state": "idle", "battery": 0.71, "temp_c": 38.5, "fps": 6.2, "last_detection": ["person", "chair"] }
```
`state`: `idle | looking | busy | error`.

### 6.4 `task.offer` (coord → nodos, broadcast)
```json
{ "task_id": "t_17", "kind": "find_object",
  "query": { "label": "backpack", "attributes": { "color": "green" }, "text": "¿dónde está la mochila verde?" },
  "deadline_ms": 4000 }
```

### 6.5 `task.claim` / `task.decline` (nodo → coord, antes del deadline)
```json
// claim
{ "task_id": "t_17", "detections": [ { "label": "backpack", "score": 0.62, "bbox": [0.81, 0.40, 0.99, 0.77], "color": "green", "edge": "right" } ],
  "crop": { "mime": "image/jpeg", "b64": "..." }, "latency_ms": 310 }
// decline
{ "task_id": "t_17", "reason": "no_match", "seen": ["person", "chair"], "latency_ms": 280 }
```
- `bbox` normalizado `[x0, y0, x1, y1]` en 0..1.
- `edge`: `left | right | top | bottom | null` si el bbox toca el borde (objeto cortado): **esto dispara la coordinación entre cámaras.**
- Nodo que no responde antes del deadline cuenta como `decline` con `reason: "timeout"`.

### 6.6 `node.look` (coord → un nodo): "@cam1 mirá a tu izquierda"
```json
{ "task_id": "t_17", "attempt": 2, "region": [0.0, 0.2, 0.4, 0.9], "hint": "cam2 vio una mochila verde cortada en su borde derecho",
  "query": { "label": "backpack", "attributes": { "color": "green" } } }
```
El nodo toma un still en **resolución completa**, recorta `region`, corre el detector sobre ese recorte (objetos chicos que a baja resolución no aparecían) y responde con `task.claim` o `task.decline` con el mismo `task_id` y `attempt`. Los celulares no giran: "mirá a tu izquierda" = zoom digital en la zona del mapa.

### 6.7 `task.cancel` (coord → nodos)
`{ "task_id": "t_17", "reason": "found" }`: el nodo deja de procesar.

## 7. Mapa del lugar (`data/map.json`)

Mapa simple de zonas con nombre; cada cámara declara qué parte de su imagen ve cada zona. Se edita a mano o arrastrando en la UI.

```json
{
  "zones": { "A": "puerta", "B": "mesa izquierda", "C": "escenario", "D": "mesa derecha" },
  "cameras": {
    "cam1": { "pos": [0.1, 0.9], "sees": [ { "zone": "A", "x": [0.0, 0.5] }, { "zone": "B", "x": [0.5, 1.0] } ] },
    "cam2": { "pos": [0.5, 0.9], "sees": [ { "zone": "B", "x": [0.0, 0.35] }, { "zone": "C", "x": [0.35, 1.0] } ] },
    "cam3": { "pos": [0.9, 0.9], "sees": [ { "zone": "C", "x": [0.0, 0.4] }, { "zone": "D", "x": [0.4, 1.0] } ] }
  }
}
```

## 8. Lógica del coordinador para `find_object` (la parte que no es teatro)

1. **Parseo**: humano escribe `@neuralos ¿dónde está la mochila verde?` → VLM en modo texto devuelve `{label, color}` en JSON. Fallback: diccionario `{mochila: backpack, botella: bottle, celular: cell phone, silla: chair, persona: person, laptop: laptop, taza: cup}` + lista de colores.
2. **Oferta**: `task.offer` a todos los nodos online, deadline 4 s.
3. **Recolección**: cada claim → VLM verifica el recorte: "¿Es una {label} {color}? Respondé JSON `{match: bool, desc: string}`".
4. **Decisión**:
   - Claim verificado con bbox **sin** `edge` → encontrado. Zona = la del mapa que contiene el centro x del bbox.
   - Claim verificado **con** `edge` o score < 0.5 → zona probable = zona del mapa en ese borde. Buscar otra cámara que vea esa zona → `node.look` con la `region` correspondiente en **su** imagen + mensaje en el chat `@cam1 mirá a tu izquierda (zona B)`.
   - Todos declinan → `node.look` al nodo con mejor cobertura de zonas no vistas, o respuesta honesta "no lo veo en ninguna cámara".
5. **Cierre**: claim confirmado → mensaje final con el recorte, zona en lenguaje natural ("en la mesa izquierda, zona B"), reacción ✅ y label `encontrado`. `task.cancel` al resto.
6. Máximo 3 `attempt` por tarea. Timeout total 20 s.

## 9. Mensajes coord ⇄ UI (`/ui`)

La UI es un cliente tonto: renderiza lo que manda el coord.

| type | dirección | payload |
|---|---|---|
| `ui.snapshot` | coord → ui (al conectar) | `{ members[], threads[], map }` |
| `member.update` | coord → ui | `{ id, name, avatar, kind: "human"/"bot"/"node", status: "online"/"looking"/"offline", battery, last_seen }` |
| `chat.post` | ui → coord | `{ thread_id?: string, text }` (sin thread_id = mensaje nuevo en el canal) |
| `chat.message` | coord → ui | `{ message_id, thread_id, author_id, text, mentions: ["cam1"], attachments: [{ kind: "image", b64, caption }], meta: { latency_ms, node_task } }` |
| `chat.typing` | coord → ui | `{ thread_id, author_id, on: bool }` ("cam2 está mirando…") |
| `chat.reaction` | coord → ui | `{ message_id, emoji, author_id }` |
| `thread.label` | coord → ui | `{ thread_id, label: "encontrado" / "buscando" / "no encontrado" }` |
| `metrics` | coord → ui | `{ task_id, total_ms, per_node: { cam1: 310 }, bytes_out_internet: 0 }` |

Cómo se ve en el chat (ejemplo real del flujo, generado por el coord):

```
👤 Fior:     @neuralos ¿dónde está la mochila verde?
🧠 neuralos: Buscando "mochila verde" en 3 cámaras…        [label: buscando]
🔵 cam1:     No veo ninguna mochila. Veo: persona, silla.
🟣 cam2:     Veo algo verde con forma de mochila, cortado en mi borde derecho. [recorte]
🧠 neuralos: @cam3 mirá a tu izquierda, zona C (escenario).
🟢 cam3:     Confirmado. [recorte nítido]
🧠 neuralos: Está en el escenario, del lado izquierdo de cam3. 2,8 s, 0 bytes a internet. ✅ [label: encontrado]
```

Los textos de los nodos los arma el coordinador con plantillas a partir de los datos (no los inventa un LLM). Así no hay alucinaciones en vivo.

## 10. Prueba mínima de aceptación (checkpoint 13:30)

- 1 celular real aparece como miembro `cam1`, con avatar y batería.
- Matar la app y reabrirla → sigue siendo `cam1`, sin miembro duplicado.
- `task.offer` de prueba → el nodo responde `decline` con `seen` y `latency_ms`.

## 11. Vigilancias y orquestación visible

El chat deja de ser usuario → Ollama → respuesta: el coordinador muestra en el hilo lo que hace con los nodos y usa los reportes del APK (`POST /v1/reports`, ~1/s). El APK no cambia; las vigilancias viven en el coordinador.

**Intención.** Cada mensaje al bot pasa por `parseIntent(text)` → `{intent: watch|ask|chat, label?}`: Ollama (`format: json`, timeout 5 s) y un diccionario es→COCO (mochila→backpack, celular→cell phone, persona/alguien→person, taza→cup, botella→bottle, …) como respaldo si Ollama falla, tarda o devuelve una etiqueta que no es COCO. Si el diccionario detecta watch/ask con patrón claro y Ollama dice chat, gana el diccionario.

**Vigilancia** (SQLite `watches`: `watch_id, thread_id, label, label_es, node_id?, created_ts, state active|fired, fired_ts, fired_by, confidence`).
1. "avisame cuando veas una mochila" → crea la vigilancia y en el hilo aparece: `neuralos → Seeker: vigilá 'backpack'` · `Seeker: ok, vigilando backpack` · `neuralos: Listo, te aviso…`. Los nodos son autores (participantes del hilo); `meta.to` marca el destinatario.
2. Matching: un reporte con `label` y `confidence ≥ 0.5`, **2 reportes seguidos** del mismo nodo (un reporte sin el label resetea el contador). Al confirmar: `Seeker → neuralos: vi backpack (82%)` y `neuralos: 🔔 Vi una mochila en la cámara del Seeker.` (`meta.alert`). La vigilancia pasa a `fired`: una alerta por vigilancia.
3. Eventos UI: `watch.update` (payload = la vigilancia) en vivo; `watches` en `ui.snapshot`. La UI muestra toast en vivo y badge 🔔 en el hilo/lista de vigilancias (persistido).

**Pregunta** ("¿qué ves?", "¿hay alguien?"): `neuralos → Seeker: ¿qué ves?` · el nodo responde con su último reporte (objetos + edad); si no reportó en los últimos 10 s lo dice · neuralos resume con Ollama (si falla, resumen determinístico).

Todo pasa por WS y queda persistido (mensajes, vigilancias). Nombre visible del nodo = `name` que manda el APK al registrarse (ej. "Seeker"); el id sigue siendo `camN`.
