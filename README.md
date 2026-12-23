# Redline

**Redline turns the drawing of an industrial plant into 3D and shows what stops when a part fails.** Then it suggests a fix, usually a standby machine.

![A failed pump stops the cooling of a data center](docs/images/failure.jpg)

In this example one pump fails. It is the only one in its loop, so the chillers trip and the cooling for the servers drops to 0 %.

> A prototype and a demonstration, not a safety analysis. All plants and drawings here are invented. No customer uses it, and it has not been tried on a drawing from a real company.

## How it works

| 1. Read the drawing | 2. Check what was found |
|---|---|
| ![Marks on a plant drawing](docs/images/reading.jpg) | ![The check step with open questions](docs/images/check.jpg) |
| Machines, lines and valves are marked on the drawing (a P&ID, the standard plan of pipes and machines). In the examples this result is prepared, your own SVG or PDF is really read. | What Redline is unsure about becomes a question. Machines, lines and valves can be corrected, with undo. |
| **3. Stop a machine** | **4. Add a standby** |
| ![The failure spreads](docs/images/failure.jpg) | ![The standby pump takes over](docs/images/standby.jpg) |
| The failure spreads through the pipes, and every machine that stops says why. | A second machine takes over and the output returns to 100 %. |

What depends on what is worked out by code from the machines, lines and valves on the drawing. A ranking shows the weakest points: how much output is lost, weighted by how often such a part typically fails.

## What works and what does not

| | |
|---|---|
| **Works** | Five example plants, from the drawing to the fix. Reading them is a replay: the result was prepared by hand, and the app says so. The failure is really calculated. |
| **Works** | Several failures at the same time |
| **Works** | An editor for machines, lines and valves |
| **Works, for simple plans** | Your own drawing as SVG or as a PDF with real lines and text, up to about 15 machines. This is done by geometry in the browser, without AI. Expect to answer questions and correct some things. |
| **Works** | Saving in the browser, and export and import as JSON |
| **Prepared, switched off** | Reading photos and scans with an AI model. The server function is written and tested with made-up answers only. It has never run against the real AI service. |
| **Prepared, switched off** | Accounts and saving to the cloud with Supabase, tested on a local Supabase |
| **Missing** | Large or unusual drawings, plants spread over several pages |
| **Simplified** | Failure rates are typical orders of magnitude per machine type, not measured data. Values that are not on a drawing are assumed. |

The full list, including known faults and what was never verified, is in [docs/STATUS.md](docs/STATUS.md).

## Run it

You need [Node.js](https://nodejs.org) 22.13 or newer.

```bash
npm ci
npm run dev      # then open the address it shows
```

To try your own upload, use a file from [`tests/plans/`](tests/plans), for example `steam.pdf`.

**For a Windows PC without Node:** `npm ci` and `npm run demo` on a computer with Node make a folder `Redline-Demo`. Copy it to the other PC and double-click `Start Redline.cmd` there. It needs no installation and no internet.

## Tests

```bash
npm test         # engine, drawings, dependencies, files, storage, then the browser tests
npm run build    # writes the app to dist/
```

The browser tests need Chromium once: `npx playwright install chromium`.

## Code

Vite and plain JavaScript, [three.js](https://threejs.org) for 3D, no UI framework.

| Folder | What is in it |
|---|---|
| `app/files/` | reads SVG, PDF and JSON: finds machines, lines and valves by their geometry |
| `app/dependencies.js` | works out what depends on what |
| `src/engine/` | the failure model |
| `app/standby.js`, `app/repair.js` | proposals for standby machines |
| `app/adapter.js`, `src/scene/` | from the drawing to the 3D plant: pipe routes, geometry, renderer |
| `app/screens/` | the screens of the app |
| `app/storage/`, `supabase/` | saving in the browser or in Supabase, database rules, the AI function |
| `fixtures/`, `tests/` | example drawings with known results, browser tests |
| `site.html`, `src/main.js`, `film/` | the earlier concept website, kept as reference |
| `docs/` | specification, status and decisions, some of it in German |

## License

[MIT](LICENSE). Fonts: Mona Sans and B612 (SIL Open Font License).
