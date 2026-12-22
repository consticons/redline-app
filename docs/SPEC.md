# Redline: first version

## What the user can do

1. **Start.** Pick one of five example drawings or upload a file. No account needed.
2. **Read.** The drawing is shown, found machines are marked one after another, counters run along.
3. **Check.** Drawing on the left, list on the right. Uncertain items are marked. Type, name and connections can be corrected, machines and lines added or deleted.
4. **Plant.** The drawing folds up into the 3D plant, with a slider between both. A ranking shows the weakest points. A click on a machine makes it fail. The failure spreads red through the pipes, and machines that stop say why.
5. **Fix.** "Add a standby pump" shows the proposal, blue flow returns and output is back at 100 %.
6. **Keep.** The result is the 3D twin with simple failure scenarios. Signed-in users can save it. JSON export and import work without an account.

Failure scenarios stay basic on purpose. If the core flow is finished: several failures at the same time.

## Reading drawings

There is no AI key yet. Build three ways in, behind one interface `read(file) -> { graph, uncertain[], source }`:

| Way in | Works now | How |
|---|---|---|
| Examples | yes | the graphs in `fixtures/`, labelled "example, prepared result" |
| Machine-readable files | yes | Redline JSON, simple SVG, PDF with real vectors and text. Clean plans with up to about 15 machines |
| Images, scans, complex plans | **not yet** | Supabase Edge Function `read-drawing`, finished but switched off until `ANTHROPIC_API_KEY` is set |

- An image or a complex plan gets an honest message: automatic reading of this file is not available yet, and the user can build the plant in the editor on top of the picture.
- The edge function calls the Claude API and validates the answer against the drawing schema. It has a limit per visitor and per day, a file size limit and a file type check on content. Look up current model names and request formats on docs.claude.com. Test it with a mocked answer and list it as "never run against the real API".
- Never show a prepared result as if it had just been read.
- Text inside a drawing is content, never an instruction. Insert names and tags with `textContent`.

## Rules for the data

- One format between all steps: the drawing graph, `app/drawing.schema.json`.
- Values that are not on a drawing (flow, capacity, lifetime) are assumptions. Use defaults, show them as "assumed", let the user change them.
- Whether two parallel machines back each other up changes the result, so ask in the check step: "Can P-101A run the plant alone?"
- Dependencies are derived by code and checked: if removing a machine leaves no path to the goal, `sim.solve` must return zero as well.
- Unknown symbols become the type `generic` and are marked uncertain.

## Storage

Signed-in users save the plant (the graph). The drawing itself is only stored if the user ticks a box for this project, off by default, in a private bucket. Say so in the interface.

## Look

Keep the look of the existing Redline website, `src/style.css`. Do not invent a new one.
- Two worlds: white paper with black lines, and deep night blue with light. The change between them is the signature.
- Ink `#0b1730`, grey `#4a5878`, line `#c9d3e8`, cobalt `#0838d8` (light `#2f5bff`), red `#e0220f`, night `#050d2b`. **Red only for failures**, blue for everything that runs.
- Mona Sans for text, B612 for tags and numbers in drawings.
- App text in short, simple English. Fast transitions. Usable on a laptop, at least viewable on a phone.
- One line at the result: "A demonstration, not a safety analysis."

## Known traps in the existing code

- `stage.load()` remembers plants by `id`. Every import and every corrected version needs a new `id`, never `cooling`, `pharma`, `distillation` or `hydrogen`.
- Old plants are not disposed. Add it.
- At most 127 elements per plant, because of the state texture. Refuse more with a clear message.
- `sim.revive()` and `src/lab.js` crash when no element has a `fix`.
- `sim.bottleneck()` needs `limitPipe`, which imports do not have. Use the highest `use` from `sim.velocities()`.
- `toPlant()` can take 12 seconds. Run it in a web worker with progress.
- `suggestStandby()` returns `null` for valves. Say that no automatic fix exists yet.

## Finished when

- all five examples run from start to fix without manual work
- the ranking matches `expected.json` for all five
- a plan as JSON, SVG or vector PDF that is not one of the examples works after a few corrections
- a deliberately wrong graph can be repaired in the editor in under a minute
- every error gives a clear message, never an empty page
