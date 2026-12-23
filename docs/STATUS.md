# Status

## Done

- Trial run (22 December 2026): `npm ci`, `npm test` and `npm run build` pass, Chromium shows the 3D plant and a pump failure, PostgreSQL 16 starts, and `supabase start` (CLI 3.8.0) works once `dockerd` has been started by hand.
- **Task 1, base** (23 December 2026): first screen, list of examples, plant screen in 3D with ranking and failure, hash routes, messages for wrong addresses and missing WebGL. Plants are built in a web worker with progress, get a new `id` each time and are disposed. More than 127 parts are refused. Clicked through with all five examples at 1440 × 900 and 390 × 844.

- **Task 2, whole story** (23 December 2026): pick an example, the drawing is marked with running counters, it folds up into the plant, a slider goes back and forth, the weakest point fails, a standby machine brings the output back to 100 %. All five examples, at 1440 × 900 and 390 × 844. Standby machines also work for every other machine that costs output, except the distillation column. New tests: `tests/story.spec.js` and `app/test-fixes.mjs`, which also compares the ranking with `expected.json`.
- **Task 3, dependencies** (23 December 2026): `app/dependencies.js` derives services, groups, `needs`, `stops` and the output from machines, lines and valves alone. The app uses it for all five examples. All losses in `expected.json` are met, except for eleven tanks and drums that count now (see DECISIONS.md). A second, separate walk through the drawing checks that every part without which nothing reaches the output also brings the calculation to zero, `lint()` reports a difference. New tests: `app/test-dependencies.mjs` (examples, 41 small plants, 500 random nets against a path search, 600 damaged drawings). Every machine that stops now says why.

- **Task 2, independent check** (23 December 2026): all five examples clicked through again at 1440 × 900 and 390 × 844, every machine and valve stopped once, by someone who did not write the code. Fixed after it: the label of a standby machine no longer hides the failed machine on the flat drawing, label lines no longer run through the text of other labels, long names in the ranking are shown in full, the tag of P-402B is no longer cut off at the sheet edge.
- **Task 4, check and correct** (23 December 2026): "Check the drawing" opens an editor beside the drawing. Machines, lines and valves can be added, changed, moved and deleted, with undo. It lists what is wrong or uncertain, asks what is not on the drawing ("Can P-101A run the plant alone?"), derives the dependencies again after every change and builds the corrected plant. A deliberately wrong graph is repaired only through the interface in `tests/editor.spec.js`. `app/test-edit.mjs` makes 750 random changes and checks the lines after each. Checked by a subagent that did not write it, at 1440 × 900 and 390 × 844, its findings are fixed.

- **Task 7, prepared AI reading** (23 December 2026): edge function `read-drawing` with limits per visitor and day, size limit, file type check on content, and an answer checked against the drawing schema. Switched off without a key. `read({ file })` in `app/read.js` uses it. Tested with a stand-in for the AI: in Node, in Chromium, once in the real Supabase edge runtime on this machine, and the limits against a real Postgres.
- **Task 6, accounts and saving** (23 December 2026): corrections and saved plants outlast a closed tab. "Save" on the plant screen, the list "Your plants" beside the examples. With Supabase connected: sign-up, confirmation, sign-in, password reset, sign-out, plants in the account, the drawing only with a tick. One storage module (`app/storage/`) with two implementations that pass the same tests. Tables, bucket and policies in `supabase/migrations/`, tested with several accounts against a local Supabase that really runs (`supabase start`, no stand-in): `npm run test:db`. `tests/accounts.spec.js` runs against a made-up service, and with `TEST_SUPABASE_URL` against the local Supabase, with real emails and links.
- **Task 5, machine-readable files** (23 December 2026): "Upload your drawing" takes JSON, SVG and vector PDF, by button or by dropping a file anywhere on the page. The file is read in the browser, what was found is marked on the own drawing, then the check step opens. A plant can be downloaded as JSON and opened again. Photos and scans get a clear message, or a question before they are sent to the AI service. Tests: `app/test-files.mjs` (ten own plans with known content, 1500 damaged files), `tests/files.spec.js` at 1440 × 900 and 390 × 844. Blind tests with 14 invented plans written by two subagents that did not write the reader: the last five at first gave 66 of 68 connections and 47 of 53 machine types right (counting plate and tube heat exchangers as the same), after fixes all connections. They are invented and simple, real plans will do worse. The second subagent was cut off by the usage limit before its report: its plans, stress files and browser script were run to the end by the author, who also looked at the pictures.

- **Task 9, several failures** (23 December 2026): "Stop another one too" stops more parts while the first stays down. Red spreads from the new one, each part can start again alone, and standby machines are offered one after the other until the output is back or a part without a fix is named. A standby now only replaces a partner that is down. New tests: `app/test-several.mjs` (30,000 random sets of failures, every step on screen compared with the calculation, all 462 pairs of parts in the examples repaired) and `tests/several.spec.js`. Checked by a subagent that did not write it, at 1440 × 900, 1280 × 720 and 390 × 844, its five findings are fixed.

- **Task 8, errors, phone, speed, first part** (23 December 2026): finding the pipe routes takes about a fifth of the time, with exactly the same routes ("Data center cooling": 3.6 to 4.1 seconds per spacing before, 0.7 after, measured in Node). A made-up plan with 95 parts takes under 2 seconds. Without WebGL the message leads to the editor, which works without 3D. If the browser takes the graphics memory away, a message with "Try again" appears. The drawing shows before 3D starts. A finger drags the selected machine in the editor, and a phone can switch between the original and the corrected drawing. A plant is shown from another side where a tall machine would hide others, so the vapour pipe of the distillation no longer looks like a triangle. Labels on the flat drawing make room for every machine. New tests: `tests/errors.spec.js`.

## Open

Task 10, see TASKS.md.

- Several failures: the ranking does not show dangerous pairs, for example two pumps that back each other up. On a phone the list shows only two parts, the others are tapped in the plant or on the drawing.

- Editor: the corners of a line cannot be drawn by hand, instruments cannot be edited, the typical life of valves and the assumed flow cannot be changed.
- Where two different streams meet, both count as needed. There is no question about it yet.
- No automatic fix for the bottoms tank T-403 and the column C-401: a second one does not fit on the sheet.
- On the flat drawing a label can still cover a machine, instrument or line where there is no free spot, above all on a phone.
- On the flat drawing a failed machine is marked by its label and red pipes, its symbol stays grey.
- In "Distillation column" the pipe to the standby pump P-402B runs through the tag of P-402 on the drawing. That comes from the prepared graph.
- Files: tables, legends in unusual places, several pages, layers, rotated symbols other than 90° and drawings with more than 40 symbols are not understood. Texts that a program saved as outlines cannot be read, the app says so.
- Files: where the drawing uses the same spot twice, for example a return line that leaves a filter at the bottom, the line in 3D can run on top of another one, because machines have fixed nozzles.
- Files: a very detailed drawing can hold the page still for up to six seconds before the message comes.
- Accounts: an account can only be deleted in the Supabase dashboard, its drawings have to be deleted there by hand. A plant with errors cannot be built and so not be saved to the account, it stays open in the browser. No versions: saving replaces. If two devices save the same plant at the very same moment, or many uploads start at once, the box about the drawing can show the wrong state and the limit of 100 drawings can be passed by a few.

## Not verified

- Files from real companies and straight from AutoCAD, Visio or draw.io. All test plans are invented and imitate the style of these programs.

- Accounts with a real project on supabase.com: its menus, its email limits, a sign-in that lasts for hours.
- Several failures: choosing the second machine on the flat drawing was not clicked through.
- **AI reading has never run against the real API:** how well drawings are read, how long it takes, what it costs. Uploading the function to a real Supabase project was not tried either, nor whether it tells visitors apart there (`addressOf()` in `limits.js`).
- Speed of the 3D view and look on a real graphics card. All checks ran with software WebGL.
- Other browsers than Chromium, and real phones.
- The editor with a screen reader, and with more than 48 parts.
