# The plant in 3D (`src/twin/`)

A plant in format 2 goes in, a plot plan to scale comes out. No AI. The app shows it at `#/3d/<id>` (`app/screens/twin.js`), linked as "New 3D" from the plant screen.

- `sizes.js` size of every machine: from the plan if it is there (volume, diameter, height, length, width), otherwise a rule of thumb from the connected pipes, otherwise typical for the type. Every value keeps where it came from.
- `network.js` joins pipes to runs. `place.js` puts the machines along pipe racks. `nozzles.js`, `route.js` lay the pipes. `layout.js` calls them.
- `kit.js`, `models.js`, `mesh.js` shapes. `look.js`, `paper.js`, `index.js` the picture. `prepare.js`, `worker.js` do the slow part beside the page.
- Workbench: `npm run dev`, then `/src/twin/demo/index.html#trains=10`.

## Tests

`npm run twin:test`: no pipe runs through another pipe or a machine (five examples, made-up plants up to 440 machines), sizes from an equipment table, same input gives the same layout, odd plants.

## Open

- Failures are not shown here yet. `Twin.states()` is ready for them; the connection waits for `src/failures/`. Until then the failure view (`#/plant/<id>`, old stage, at most 127 parts) stays.
- Known places (`place`) are ignored.
- Reading a file still refuses more than 127 parts (`app/files/repair.js`), so large plants only reach this view once the reader gives format 2.
- The rules of thumb in `sizes.js` are not checked against sources.
- Not verified: speed on a real graphics card, real public plans with many sheets.
