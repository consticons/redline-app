# The plant in 3D (`src/twin/`)

Work in progress, not connected to the app yet. A plant in format 2 goes in, a plot plan to scale comes out. No AI.

- `sizes.js` size of every machine: from the plan if it is there (volume, diameter, height, length, width), otherwise a rule of thumb from the connected pipes, otherwise typical for the type. Every value keeps where it came from.
- `network.js` joins pipes to runs. `place.js` puts the machines along pipe racks. `nozzles.js`, `route.js` lay the pipes. `layout.js` calls them.
- `kit.js`, `models.js`, `mesh.js` shapes. `look.js`, `paper.js`, `index.js` the picture. `prepare.js`, `worker.js` do the slow part beside the page.
- Workbench: `npm run dev`, then `/src/twin/demo/index.html#trains=10`.

## Next steps

1. `test/clash.mjs` is an independent check and has just been written. On the made-up plants it reports no pipe through a foreign machine and no overlapping machines. It does report pipes that touch each other (6 per train, for example `p-18` and `p-14`) and pipes inside their own machine. Probably these are pipes that meet at a branch, and the ends at the nozzle. This is **not proven yet**: leave out pipes that share an item near that item, and the last piece at the own machine, then look at what is left and fix it in `route.js`.
2. Turn it into tests with `node --test`: clashes, sizes from an equipment table (0.63 m³, d 900, h 1400), same input gives the same layout, odd plants (empty, one machine, no ports, no sizes, loops). Add them to `npm test`.
3. When `src/model/plant.js` and `bridge.js` are on `claude/night`: all five examples and the plans in `tests/plans/`, then a real public plan.
4. Known places (`place`) are ignored so far. Standby machines should appear through `hide`.
5. Connect it with the screens, then `npm run build`, `npm test`, browser at 1440 × 900 and 390 × 844, check by somebody else, merge into `claude/night`.
6. Sources of the rules of thumb into this file, decisions into `docs/DECISIONS.md`, state into `docs/STATUS.md`, report with pictures.

Not verified: speed on a real graphics card, `npm run build` and `npm test` with this folder.
