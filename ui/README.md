# neuralOS · UI

Chat estilo Vercel Board (Geist, negro, bordes finos). Sin datos mock: muestra solo lo que hay en el
coordinador (`server/`, SQLite): mensajes, celus registrados como miembros, sus detecciones y el mapa
(vacío hasta que se registra un nodo).

```bash
npm i
npm run dev     # http://0.0.0.0:5173 (también por Tailscale: http://100.85.104.80:5173)
npm run build
```

- `src/data/protocol.ts`: tipos del contrato coord ⇄ UI (specs §9) + `DataSource`.
- `src/data/coordSource.ts`: WebSocket a `/ws`, que Vite proxea a `COORD_URL` (default `http://127.0.0.1:8797`).
  `/v1` también se proxea, así un celu puede registrarse contra `:5173`.
- Si el coordinador no responde: aviso "coordinador desconectado", composer deshabilitado y reintento cada 2 s.
- Hay un hilo "General" donde neuralos responde sin @; en el canal, mencioná `@neuralos`.
- Reacciones: click en un chip alterna la tuya; `+☺` abre el picker. Se guardan en el coordinador.
