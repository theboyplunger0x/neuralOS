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
