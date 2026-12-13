# neuralOS · plan de hoy (SHIP BA, dom 13/12)

**Horario Buenos Aires.** Código hasta las **18:00**, pitches 18:30, demo de **90 s**, hook en los primeros **5 s**.
Contrato técnico: ver `specs.md`. Lo marcado **[supuesto]** hay que confirmarlo en el primer checkpoint.

## Qué mostramos

`@neuralos`: un bot tipo mención (como Grok en X) cuya inferencia corre en dispositivos locales. En un chat estilo Vercel Board hecho por nosotros, alguien pregunta *"@neuralos ¿dónde está la mochila verde?"*, se abre un hilo, las 3 cámaras (celulares viejos) son miembros del chat, toman o rechazan la tarea, la Mac redirige con menciones (*"@cam1 mirá a tu izquierda"*) usando el mapa, una cámara confirma con un recorte y el hilo se cierra con ✅ `encontrado`.

**Fuera de alcance hoy:** pagos, streaming en vivo, elección dinámica de coordinador, múltiples canales, auth.

## Reparto

| | Fior (Joaquin) | Marc |
|---|---|---|
| Dueño de | Server en la Mac, orquestador, Ollama, UI estilo Board | APK, cámara, detector on-device, hotspot |
| Entrega | `server/` + `ui/` + `data/map.json` | APK instalado en los 3 celus + red estable |

## Horario

| Hora | Fior | Marc | Checkpoint |
|---|---|---|---|
| **11:45–12:15** | Leer `specs.md` juntos y congelarlo. Crear `server/` (Node + ws) y `ui/` (Vite + React). `ollama pull qwen3-vl:8b` (o `:4b`) **ya**, tarda. | Hotspot andando, IP de la Mac fija/conocida. Proyecto APK con CameraX + cliente WS. | Contrato v1 congelado |
| **12:15–13:30** | Server: `/node` y `/ui`, registro con `nodes.json`, heartbeat/offline. **Script `fake-node.js`** que simula 3 cámaras (con imágenes de una mochila verde de prueba) para no depender de Marc. UI: lista de miembros + canal + hilo. | `node.hello`, `node_id` UUID persistente, `node.status` cada 3 s, reconexión automática con backoff (1, 2, 4 s). Campo "URL del coordinador". | **13:30 · CP1:** 1 celu real aparece como `cam1`; matar app y reabrir → sigue siendo `cam1`, sin duplicado. Medir latencia del VLM en la Mac con 1 imagen. |
| **13:30–14:00** | Comer rápido. Arreglar lo que rompió CP1. | Ídem. | |
| **14:00–15:30** | Orquestador: parseo de la pregunta (VLM + fallback diccionario), `task.offer`, recolección con deadline, verificación del recorte con VLM, lógica de `edge` → `node.look`, mensajes con plantillas. UI: hilos, adjuntos de imagen, typing "cam2 está mirando…", reacciones, label. | MediaPipe Object Detector (EfficientDet-Lite0) sobre frames de preview, `task.claim/decline` con bbox normalizado y `edge`, recorte JPEG ≤640 px, color dominante HSV. `node.look`: still en full-res + recorte de `region` + detección. | **15:30 · CP2:** E2E con 1 celu y una mochila real: pregunta → claim → recorte en el chat → ✅. |
| **15:30–16:30** | Los 3 celus en la mesa. Calibrar `map.json` (zonas y rangos x). Panel de métricas (latencia total, por nodo, "0 bytes a internet"). Pulido visual. | Instalar APK en los 3. Estabilidad: pantalla siempre encendida, cargadores, temperatura. Soportes/trípodes improvisados con ángulos fijos. | **16:30 · CP3: feature freeze.** 3 corridas seguidas sin tocar código. Si falla >1 de 3, simplificar (ver Plan B). |
| **16:30–17:00** | Ensayo del guion con tiempo. Escena preparada: el caso de borde (mochila visible cortada en cam2 y completa en cam3) que dispara `node.look`. | Ídem, ajustar encuadres para que el caso de borde se repita. | |
| **17:00–17:20** | **Grabar video de backup**: grabación de pantalla de la UI + celu filmando la mesa con los 3 celus, una corrida completa limpia. Guardarlo en local y en un pendrive/AirDrop. | Filma la escena física. | Video de backup listo |
| **17:20–17:50** | Ensayo del pitch ×3 con cronómetro. Preparar config de escenario: IP, mapa, modelo pre-cargado (`OLLAMA_KEEP_ALIVE=-1`). | Cargar celus al 100 %. Modo avión + WiFi en los 3. | |
| **17:50–18:00** | Commit final. | Commit final del APK. | **18:00 code freeze** |
| **18:00–18:30** | Llevar todo al escenario, re-calibrar `map.json` si cambian los ángulos (tener 2 presets: "mesa" y "escenario"). | | |

## Plan B (decidir a las 16:30, no a las 18:20)

1. **`node.look` no confiable** → mantener la redirección pero con la escena preparada, y si no hay `edge`, el coord igual pregunta a la cámara con mejor cobertura de la zona. Sigue siendo real.
2. **VLM lento (>6 s)** → pasar a `qwen3-vl:4b` o `:2b`, recortes de 384 px, o verificar solo el mejor claim.
3. **Hotspot inestable en el venue** → router/hotspot propio de la Mac o un celu dedicado solo a dar red, sin datos móviles.
4. **Todo se cae en el escenario** → el video de backup, narrado en vivo. Decirlo sin drama.

## Guion de la demo (90 s)

| Tiempo | Qué pasa | Qué se dice |
|---|---|---|
| **0–5 s** | Fior levanta un celu viejo, apunta a los otros dos en trípodes. | **"Estos tres celulares viejos están mirando este escenario. Ninguno tiene internet."** |
| 5–15 s | Pantalla: chat con 3 miembros cam1/cam2/cam3 online, avatar y batería. | "neuralOS convierte los dispositivos que ya tenés en una red de IA local. Le hablás como a un bot del chat." |
| 15–50 s | Se tipea `@neuralos ¿dónde está la mochila verde?`. El hilo se llena: cam1 rechaza, cam2 ve algo cortado, neuralos menciona a cam3, cam3 confirma con recorte, ✅ `encontrado`. | Narración mínima, dejar que el hilo hable: "cam2 la ve a medias… neuralos le pide a cam3 que mire esa zona… confirmado." |
| 50–70 s | Panel de métricas: latencia total, por nodo, **0 bytes a internet**. | "Cada celu detecta en el dispositivo y solo manda un recorte cuando encuentra algo. La Mac verifica con un modelo de visión local. Las cámaras usan la info de las otras: cam3 miró donde cam2 dijo." |
| 70–85 s | Opcional si sobra tiempo: alguien mueve la mochila y se repregunta. Si no, slide/visual de "cajón de celulares → red privada". | "Cámaras de seguridad que entienden, sin mandar tu casa a la nube, con hardware que ya está en un cajón." |
| 85–90 s | Logo. | **"neuralOS. Tu red de IA, en tus dispositivos."** |

Reglas del pitch: no explicar arquitectura antes del segundo 50. No decir "intentamos". Si un jurado pregunta, ser honesto: la inferencia pesada es en la Mac, dentro de la red local.

## Crítica de jurado (para no autoengañarnos)

- **El riesgo #1 es que parezca guionado.** La redirección entre cámaras tiene que verse causada por datos (mostrar el bbox cortado de cam2 en el recorte). Si no se puede mostrar la causa, pierde la gracia.
- **"Ninguno tiene internet" tiene que ser verificable**: modo avión visible en un celu, o el contador de bytes. Si un jurado duda, perdemos el hook.
- **Detección COCO es limitada** (80 clases). Elegir objetos de la demo que estén en COCO: mochila (`backpack`), botella, taza, laptop, celular. **No** prometer "cualquier objeto".
- **Celus de 4 GB + cámara + detector** pueden calentarse o throttlear. **[supuesto]** 5–10 fps en EfficientDet-Lite0; medir en CP2. No necesitamos más que 2 fps.
- La luz del escenario cambia los colores: probar "verde" con la luz de ahí antes de las 18:30 si es posible.
