# Status

## Done

- Trial run (22 December 2026): `npm ci`, `npm test` and `npm run build` pass, Chromium shows the 3D plant and a pump failure, PostgreSQL 16 starts, and `supabase start` (CLI 3.8.0) works once `dockerd` has been started by hand.
- **Task 1, base** (23 December 2026): first screen, list of examples, plant screen in 3D with ranking and failure, hash routes, messages for wrong addresses and missing WebGL. Plants are built in a web worker with progress, get a new `id` each time and are disposed. More than 127 parts are refused. Clicked through with all five examples at 1440 × 900 and 390 × 844.

## Open

Tasks 2 to 10, see TASKS.md. For task 2 still missing: the reading step, the slider between drawing and plant (there is a button now), the fix.

- "Data center cooling" takes about 12 to 14 seconds to build here, the others under 4.
- Tanks and some vessels are in no service of the examples, so stopping them changes nothing. The app says that this is not known. Task 3 should cover them.
- In "Distillation column" the vapour pipe makes an odd triangle above the column. It comes from the automatic pipe routing.

## Not verified

- Speed of the 3D view and look on a real graphics card. All checks ran with software WebGL.
- Other browsers than Chromium, and real phones.
