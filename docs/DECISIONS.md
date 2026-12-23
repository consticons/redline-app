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

## Task 7, prepared AI reading (23 December 2026)

- **Model:** `claude-opus-5-6`, medium effort. To change: the secret `AI_MODEL`, or `request()` in `supabase/functions/read-drawing/model.js`.
- **Limits:** 5 drawings per visitor and 30 for everybody per day, 5 MB per picture, one reading at most 130 seconds. To change: secrets, see `docs/SETUP_KI.md`.
- **Visitors without an account may use it,** because the specification says that everything except saving works without one. A visitor is counted by a hash of the address that changes every day. To change: `verify_jwt` in `supabase/config.toml`.
- **The browser puts every picture on a white 16:9 sheet of 2560 × 1440.** That is the largest size the model sees without scaling, so its positions fit the sheet exactly. To change: `WIDTH` and `HEIGHT` in `app/read-picture.js`.
- **The function takes PNG and JPEG only.** A PDF page has to be turned into a picture in the browser first, because positions on a PDF cannot be traced back reliably.
- **The model only describes the drawing.** Services and dependencies are derived by our own code afterwards. Broken references, double tags and missing pipe sizes are repaired and listed as uncertain, never silently.
- **The answer starts at once with spaces,** because Supabase cuts a silent connection after 150 seconds. Errors after that point come with status 200 and `{ "error": … }`.
- **No upload button yet.** It belongs to task 5, together with the other files.
