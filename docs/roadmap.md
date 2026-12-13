# neuralOS · roadmap post-hackathon

> Alineado a la secuencia que veníamos planteando para el README (primero nodos y coordinador en LAN, después demos de observación y de código, el OS propio como línea aparte). **No pude leer el README del repo (privado)**: ajustar los nombres de las fases si difieren.

## Fase 0 · Lo que queda de hoy (SHIP BA)
- Contrato v1 nodo ⇄ coordinador (WS + JSON), IDs estables, reconexión sin duplicados.
- `@neuralos` en un chat propio estilo Board, 3 cámaras, VLM en la Mac.
- Deuda aceptada: imágenes en base64 por WS, coordinador fijo, sin auth, mapa a mano.

## Fase 1 · Base sólida del nodo (semana 1–2)
- Prueba original del README: 2+ celus + compu, cada nodo recibe una tarea simple y responde `id + hora`; desconectar/reconectar sin duplicados, **con tests automáticos**.
- Descubrimiento automático (mDNS/NSD en Android) en lugar de tipear la IP.
- Auth de nodos: emparejamiento por QR con clave compartida; mensajes firmados.
- Transferencia de imágenes por HTTP aparte del WS (subidas, reintentos).
- Servicio en primer plano en Android para correr con pantalla apagada; manejo de batería y temperatura.

## Fase 2 · Demo 1: observar una sala (semana 2–4)
- Reportes periódicos por nodo: dispositivo, hora, descripción, transcripción de audio, imagen temporal (con borrado automático).
- Audio on-device (Whisper chico / VAD) en el nodo más fuerte (Solana Seeker).
- Timeline consultable por voz: "¿qué pasó en la puerta entre las 3 y las 4?".
- Mapa del lugar calibrado desde la UI (arrastrar cámaras y zonas), no a mano.
- Producto candidato: **cámaras de seguridad privadas que entienden**, con celus viejos.

## Fase 3 · Demo 2: tareas de código en el celular (mes 2)
- El coordinador manda una tarea de código a un nodo que corre un modelo local (LLM chico vía llama.cpp / MLC en Android).
- Medir calidad, latencia y memoria por dispositivo; tabla de qué modelo cabe en 4 GB.
- Scheduler que asigna tareas según capacidades declaradas en `node.hello`.

## Fase 4 · Coordinador dinámico (mes 2–3)
- Cualquier nodo puede ser coordinador; elección cuando cae el actual (empezar simple: el de más RAM/batería gana, con lease y heartbeat).
- Estado replicado mínimo (nodos, tareas en curso) para que el cambio no pierda tareas.
- Funcionamiento 100 % offline una vez descargados los modelos, verificado.

## Fase 5 · Distribución
- APK firmado + instalación guiada por QR; workspace UI como app de escritorio.
- Multi-canal / multi-espacio en el board; permisos por canal.

## Línea aparte · OS propio
- Investigación separada del app: imagen Android mínima/headless para convertir celus viejos en nodos dedicados (arranque directo al agente, sin launcher). No bloquea ninguna fase anterior.

## Métricas para decidir si seguir
- Latencia pregunta → respuesta < 5 s con 3 nodos.
- Reconexión sin duplicados en 100/100 pruebas.
- Un nodo de 4 GB aguanta 8 h detectando sin throttling severo.
- 3 personas fuera del equipo instalan y usan la demo de cámaras sin ayuda.
