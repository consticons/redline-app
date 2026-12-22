# Redline

Reads the drawing of an industrial plant, builds the plant in 3D and shows what stops when a part fails.

**Status:** in development. This is a demonstration, not a safety analysis. The example plants are invented.

```bash
npm ci
npm run dev      # local server
npm test         # routes, drawings, failure model, standby machines
npm run build    # writes the app to dist/
```

| Folder | What is in it |
|---|---|
| `app/` | drawing graph to plant, standby proposals, schema, tests |
| `src/engine` | failure model |
| `src/scene` | geometry, symbols and the renderer (three.js) |
| `fixtures/` | five drawings with known results |
| `site.html`, `src/main.js`, `film/` | the existing concept website, kept as reference |
| `docs/` | specification, tasks, status |

Failure rates are typical orders of magnitude per machine type, not measured data.
Fonts: Mona Sans and B612 (SIL Open Font License).
