# Architecture

How Redline is put together, and who changes what. Written on 26 December 2026 for the rebuild.

The goal: read process flow diagrams and P&IDs of whole plants, from any source and over many sheets, show the plant in 3D, and show what a failure does. No floor plans, no electrical drawings. Live values come later and already have a place.

## The parts

```
 file(s) ──> src/read ──> PLANT ──> src/twin      ──> 3D
                            │  └──> src/failures  ──> what stops, why, how sure
             app/ (screens) ┴ changes it, stores it, shows everything
```

One thing holds it together: **the plant**, a plain JSON object. Every part takes it or gives it. The parts never call each other, only `app/` calls them.

| Folder | Job | May import |
|---|---|---|
| `src/model/` | the plant: format, catalogue of types, checks, helpers, conversion | nothing |
| `src/read/` | file to plant | `src/model` |
| `src/twin/` | plant to 3D | `src/model`, three |
| `src/failures/` | plant and causes to effects. The app asks it through `app/outage.js` | `src/model` |
| `app/` | screens, editor, storage, accounts | all of them |

`src/model`, `src/read` and `src/failures` also have to run in Node and in an edge function: no DOM at the top of a file.

## The plant

- Format: `src/model/plant.schema.json`. Every field is explained there.
- Example with two sheets: `src/model/examples/two-sheets.json`.
- Types, their usual ports and all units: `src/model/catalog.js`.
- Kinds of doubt: `src/model/doubts.js`.

```
sources   the files it was read from        signals  dashed lines: measures, controls, trips, drives, supplies
sheets    each with its own size and units  links    two connectors on different sheets are one pipe
items     every symbol, junction and end    groups   equal machines side by side, and how many have to run
lines     what a line number says           doubts   what was not clear, and what was chosen
pipes     one piece between two items
```

### Rules

1. **Ids are not tags.** `id` is made by us, unique in the whole plant, never shown and never changed. `tag` is what is printed, letter by letter (`PV4712.02`). It can be missing and it can exist twice. Never look something up by its tag.
2. **A pipe runs between exactly two items.** A valve in it, a branch, a reducer: each is an item, and the pipe in front of it and behind it are two pipes. So the order along a line is always clear. Pipes with the same `line` belong to the same line number.
3. **A branch is a `junction`. An open end is a `connector`.** `connector-supply` brings something in, `connector-delivery` and `connector-waste` take it away, `connector-sheet` goes on on another sheet, `connector-open` means nobody knows.
4. **Supplies are items.** Cooling water, steam, power and instrument air are a `connector-supply` with a `utility`, so they can fail. Power and air have no pipe, a signal `supplies` leads to whoever needs them.
5. **Every value has an origin.** `origin["props.dn"].by` is `drawing`, `legend`, `file`, `ai`, `rule`, `typical` or `user`, and `sure` runs from 0 to 1. `*` covers the fields that are not listed. **What nobody knows is left out.** A part that needs a value anyway takes a usual one, reports it as assumed, and does not write it into the plant.
6. **Redline decides by itself and keeps the doubt.** Pick the likeliest reading, add a doubt with a `code` and the other options, state `decided`. Never read the `text` of a doubt in code.
7. **A missing port is no error.** The pipe then has a connection of its own. It never shares one with another pipe.
8. **Ports with different `circuit` never exchange their fluid,** for example the two sides of a heat exchanger.
9. **Results do not stand in the plant:** no dependencies, no 3D positions, no ranking, no main path. They are worked out again each time. `place` is only for positions that somebody knows.
10. **Sheets keep their own size and units.** Positions are those of the original page. Nothing is squeezed onto 1600 × 900.
11. **No upper limit on parts.** A part that has one (graphics) handles it by itself.
12. **Unknown means `unknown`.** A symbol that is not in the catalogue stays in the plant and is shown as a box. If a type is missing, tell the owner of `src/model`.
13. **Live values later:** they will be stored apart, as rows of time, item id and value. An instrument already says in `measures` what it measures.

### Helpers

`src/model/plant.js` (tested in `src/model/test.mjs`):

```js
import { newPlant, addSource, addSheet, addItem, addPipe, addLine, addSignal, addLink, addGroup, addDoubt, insert, branch, remove, index, valueOf, setValue, nameOf, runsOf } from '../model/plant.js';

const p = newPlant({ name: 'My plant' });
const a = addItem(p, { type: 'pump', tag: 'P-1', sheet, at });          // makes the id, kind and usual ports
const pipe = addPipe(p, { from: { item: a.id, port: 'out' }, to: { item: b.id }, path, line });
insert(p, pipe, { type: 'valve-ball', at: [x, y] });                     // splits the pipe, returns the valve
branch(p, pipe, [x, y]);                                                 // splits the pipe, returns the junction
remove(p, thing);                                                        // signals, links, groups and doubts go with it
setValue(pipe, 'dn', 80, { by: 'user' });                                // a value and where it comes from, in one step

valueOf(p, pipe, 'dn');     // { value: 80, by: 'typical', sure: 0.3 } or null. Asks the pipe, then its line
const ix = index(p);        // ix.item(id), ix.pipe(id), ix.line(id), ix.pipesAt(itemId), ix.signalsAt(id), ix.across(connectorId)
runsOf(p);                  // for 3D and lists: pipes joined to runs that go through valves and past branches
                            // [{ id, line, pipes: [{ id, back }], from, to, path: [{ sheet, points }],
                            //    on: [{ item, t }], branches: [{ item, t, run, end }] }], t from 0 to 1
```

`src/model/check.js`: `check(plant)` returns `[{ level: 'error' | 'warn', on, code, text }]`. An error means that the plant contradicts its own format. Nobody hands on a plant with errors.

`src/model/bridge.js` translates from and to the old drawing graph (`app/drawing.schema.json`): `fromGraph(graph, uncertain)` returns a plant, `toGraph(plant)` returns `{ graph, uncertain, names, ids }`. `names` maps an id of the plant to the tag or line id in the graph, `ids` is the way back. **It keeps the present app running while the parts are exchanged one by one.** `toGraph` loses what version 1 cannot hold (the list stands at the top of the file). Nothing new is built on version 1.

## What the parts offer

```js
// src/read/index.js
read(files, { signal, onProgress }) -> { plant, pictures }     // pictures: sheet id -> Blob, for showing the original
// Accepts several files and pages at once. Joins sheets with `links`. Never throws for a hard drawing, only for a file it cannot open.

// src/twin/layout.js, without three, runs in a worker
layout(plant) -> { items: { [id]: { at, turn, size, assumed } }, pipes: { [id]: { path, radius } }, bounds, report }
// src/twin/index.js
new Twin(element)  .show(plant, layout)  .states({ [id]: 'runs' | 'reduced' | 'stopped' | 'failed' })
                   .focus(id)  .fold(0..1)  .on('pick', id => …)  .close()

// src/failures/index.js
fail(plant, causes) -> { output, states, why, order, assumed }  // causes: [{ on: id, mode: 'stops' | 'closed' | 'open' | 'blocked' | 'leaks' }]
rank(plant) -> [{ on, lost, … }]                                // weakest points first
// states, why, order: by id. assumed: the values the result depends on, as { on, field }
```

`states` from `src/failures` goes straight into `Twin.states()`.

## Who changes what

One owner per file. If you need something in a file of somebody else, send its owner a message instead of changing it.

| Area | Owns | Old files it replaces and looks after until then |
|---|---|---|
| **Model** | `src/model/`, `docs/ARCHITECTURE.md`, `app/storage/`, `app/work.js`, `supabase/migrations/` | `app/drawing.schema.json`, `app/files/json.js`, `app/files/repair.js`, `app/model.js` |
| **Reading** | `src/read/`, `supabase/functions/read-drawing/`, `scripts/ai-check.mjs`, `tests/plans/` | `app/files/` (without `json.js` and `repair.js`), `app/read.js`, `app/read-picture.js`, `app/read-file.mjs` |
| **3D** | `src/twin/` | `src/scene/`, `src/plants/`, `src/tags.js`, `app/adapter.js`, `app/build.js`, `app/build.worker.js`, `app/plant-view.js` (only the stage in it) |
| **Failures** | `src/failures/`, a new edge function for the AI part | `src/engine/`, `src/failure.js`, `app/dependencies.js`, `app/standby.js`, `app/repair.js` |
| **Screens** | `app/screens/`, `app/main.js`, `app/router.js`, `app/ui.js`, all CSS, `index.html`, a new `app/panel.js` for the controls beside the 3D view | `app/edit.js`, `app/sheet.js`, `app/sheet-view.js`, `app/drawn.js`, `app/reading.js`, `app/save-panel.js`, `app/saved-list.js` |
| **Pilot customers** | `tests/pilots/`, `docs/PILOTS.md` | none. Reports faults to the owner of the file |

- DEXPI files (`src/read/dexpi.js`) are built by Model, everything else in `src/read/` by Reading.
- Tests lie beside the code of their area. Existing tests belong to whoever owns the tested file.
- Shared by all, only add to them, in small commits: `package.json`, `docs/DECISIONS.md`, `docs/STATUS.md`, `docs/BLOCKED.md`. Put your entries under a heading of your own.
- The website (`site.html`, `src/main.js`, `src/sections/`) uses `src/scene/`, `src/plants/` and `src/engine/`. Leave them in place until the new parts are in use.

## Order

1. This document, the format and the example (done).
2. `plant.js`, `check.js`, `bridge.js`. From here everybody can build against real plants: `fromGraph()` turns all five examples and all test plans into version 2.
3. All areas side by side, each in its own folder. The old app keeps running.
4. Each part is switched on in `app/` when it is at least as good as the old one, by the owner of Screens together with the owner of the part.
5. Remove what is no longer used.

Changes to the format after step 1: only new optional fields, and every user of the format gets a message. The version goes up only if old files could be misread.
