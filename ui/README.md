# neuralOS · UI (mock)

Chat estilo Vercel Board (Geist, negro, bordes finos). Datos mock con la forma de `docs/specs.md` §9.

```bash
npm i
npm run dev     # http://0.0.0.0:5173
npm run build
```

- `src/data/protocol.ts`: tipos del contrato coord ⇄ UI + interfaz `DataSource`.
- `src/data/mock.ts`: `MockSource` (snapshot + flujo "mochila verde" del §9). Postear con `@neuralos ¿dónde está la mochila verde?` reproduce el flujo; otro objeto termina en `no encontrado`.
- Reacciones: click en un chip alterna la tuya; `+☺` abre el picker. Son estado local (el §9 no define reacciones ui → coord).
- Para conectar al coordinador real: implementar `DataSource` sobre `ws://<mac>:8787/ui` y reemplazar `new MockSource()` en `src/App.tsx`.

## Modelo local (Ollama)

Cada mensaje con `@neuralos` va a Ollama con streaming (`src/data/localModel.ts`, `src/data/ollama.ts`):
el system prompt arma el contexto con el estado mock (canal, miembros, mapa, detecciones) y se adjuntan
los recortes mock de cam2/cam3 como PNG base64. El browser habla con `/ollama`, que el dev server de Vite
proxea a `OLLAMA_URL` (sin CORS).

```bash
OLLAMA_URL=http://100.116.98.70:11434 VITE_OLLAMA_MODEL=qwen3.5:2b npm run dev   # esos son los defaults
```

Si Ollama no responde (error, sin primer token en 30 s o más de 90 s en total), el hilo muestra
"modelo local offline, usando demo" y corre el guion del §9. El proxy solo existe en `npm run dev`.

## Con el coordinador (server/)

La UI se conecta a `/ws` (Vite lo proxea a `localhost:8788`, ver `server/README.md`). Si el server no está,
cae al modo local (mock + `/ollama` directo) con un aviso arriba, y reintenta cada 5 s.
