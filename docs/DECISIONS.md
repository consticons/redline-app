# Decisions

Open points that were decided without asking: what was open, what was chosen, how to change it.

## Made before the first night (22 December 2026)

- **Account:** first screen offers sign-in, but Redline also works without one. Reason: Supabase comes later, and visitors should be able to try it at once. To change: require sign-in on the first screen.
- **Publishing:** only by hand, with the workflow "Publish test version". It builds `claude/night`.
- **Two Supabase projects,** one per app, so that each can be changed or deleted alone.

## Task 1, base (23 December 2026)

- **No upload yet.** The screen "Pick a drawing" shows only the five examples until task 5 works, so there is no dead button. To change: add it in `app/screens/drawings.js`.
- **No sign-in yet, even if Supabase keys are set.** Task 6 adds it in `app/screens/start.js`.
- **Order of examples:** the heating skid comes first, it is the smallest and builds in the shortest time. To change: the list in `app/examples.js`.
- **Browser tests are part of `npm test`.** They need Chromium, version as for `@playwright/test` 1.63.0. To change: take `test:e2e` out of `test` in `package.json`.
- **`app/preview.js` was removed.** `app/plant-view.js` does the same and more.
- **Picture on the first screen** (`public/start.jpg`) is a still from the website's own 3D stage, showing the hydrogen example.

## Task 2, whole story (23 December 2026)

- **Reading and building run at the same time.** While the beam crosses the drawing, the plant is built in the background. The step is always labelled "Example, prepared result". It takes 5 seconds and can be skipped. To change: `SECONDS` in `app/reading.js`.
- **The plant opens by itself after reading.** The check step of task 4 belongs between the two, in `app/screens/plant.js` after `reading.play()`.
- **The slider folds the plant,** from the flat drawing on the left to the lit plant on the right. It replaces the button "Show the drawing".
- **One button leads through the story:** "Stop the weakest point", then "Add a standby …". Everything can still be clicked freely.
- **The fix for the weakest machine is built in from the start** and hidden, so it appears at once. For any other machine the plant is built once more, which can take several seconds and may move machines a little.
- **An accepted standby stays** when another machine gets one too. Only the latest can be taken out again.
- **A standby machine is assumed to be as strong as the one it replaces** and to need the same supplies. To change: `suggestStandby()` in `app/standby.js`.
- **A standby counts as available for its whole group.** With a third chiller, for example, the plant also gets by with one cooling tower less, so those leave the ranking. That comes from the simple model in `src/engine/sim.js` and is generous. To change: count `fix` there only while its partner is down.
- **Red bars only for the machine that is down,** not for the top of the ranking as on the website, because the specification keeps red for failures.
- **No automatic fix** for valves, and none where a second machine does not fit on the sheet (the distillation column). The app says so.
- **Three spacings are tried side by side** in separate workers on devices with four or more processor cores, one after the other on smaller ones. To change: `GAPS` in `app/build.js`.
- **On the flat drawing a label moves beside its machine** when it would hide another labelled machine, for example the failed pump above its standby. To change: `Tags.set()` in `src/tags.js`.

## Task 3, dependencies (23 December 2026)

- **Tanks and drums count.** `expected.json` says that T-101, T-301, T-303, T-401, T-402, T-403, V-401, V-502, T-501, T-701 and T-702 lose nothing, because the prepared model leaves them out. The specification asks for zero output when no path is left, so now they stop the plant (T-101 costs 82 %, a thin line leads around it). `expected.json` is unchanged, the differences are listed in `app/test-dependencies.mjs`. The order of all other parts is the same. To change: leave out vessels in `build()` in `app/dependencies.js`. What comes after the goal does not count. What a full tank could still supply for a while is not modelled.
- **The examples are derived too.** From the prepared result only the things stay that are not on a drawing: how much a machine carries, whether a valve has a way around it, names and flows. Valves that the prepared result leaves out (FV-501, LV-501, PV-502) count as having a way around them, as in `expected.json`.
- **Defaults without such information.** One machine carries 1.1 times the need. Twins with the letters A and B back each other up, all others share the work (1.2 together), also electrolyser stacks. A valve has no way around it. A thinner line beside a machine carries less, by its cross section. To change: `share()` and `ALONE`, `SHARED` in `app/dependencies.js`, or `capacity` and `bypass` on the machine or valve.
- **Different streams that meet are all needed,** also streams from different outlets of one machine. Ways that part and meet again can replace each other: with the same kind of machine in each they share or back each other up like twins, otherwise each carries what its pipe allows. A tag like P-1 and P-2 means shared, P-1A and P-1B means backup. Machines with several connections that stand side by side inside a loop count as backup in any case, because the simple model cannot run a loop at part load. A small vessel on a line of half the size or less (dosing, expansion) is not needed.
- **A blocked way out stops a machine,** for example the column when its bottoms pump fails. A tank with several outlets runs on while one of them is open.
- **What the plant is for** is guessed if nobody says it: server racks first, then a tank with "product", "storage" or "output" in its name, then the largest line. To change: `goal` in the graph.
- **Changed in the engine** (`src/engine/sim.js`): a service can have several `upstream` services, `into` stops it when nothing takes its flow, and a group can contain a service, for a branch with several machines. Old plants give the same results.
- **A phone shows five labels at most** for a failure, one for each reason first. To change: `PHONE_LABELS` in `app/plant-view.js`.
## Task 7, prepared AI reading (23 December 2026)

- **Model:** `claude-opus-5-6`, medium effort. To change: the secret `AI_MODEL`, or `request()` in `supabase/functions/read-drawing/model.js`.
- **Limits:** 5 drawings per visitor and 30 for everybody per day, 5 MB per picture, one reading at most 130 seconds. To change: secrets, see `docs/SETUP_KI.md`.
- **Visitors without an account may use it,** because the specification says that everything except saving works without one. A visitor is counted by a hash of the address that changes every day. To change: `verify_jwt` in `supabase/config.toml`.
- **The browser puts every picture on a white 16:9 sheet of 2560 × 1440.** That is the largest size the model sees without scaling, so its positions fit the sheet exactly. To change: `WIDTH` and `HEIGHT` in `app/read-picture.js`.
- **The function takes PNG and JPEG only.** A PDF page has to be turned into a picture in the browser first, because positions on a PDF cannot be traced back reliably.
- **The model only describes the drawing.** Services and dependencies are derived by our own code afterwards. Broken references, double tags and missing pipe sizes are repaired and listed as uncertain, never silently.
- **The answer starts at once with spaces,** because Supabase cuts a silent connection after 150 seconds. Errors after that point come with status 200 and `{ "error": … }`.
- **No upload button yet.** It belongs to task 5, together with the other files.
