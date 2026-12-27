# Decisions

Open points that were decided without asking: what was open, what was chosen, how to change it.

## Made before the first night (22 December 2026)

- **Account:** first screen offers sign-in, but Redline also works without one. Reason: Supabase comes later, and visitors should be able to try it at once. To change: require sign-in on the first screen.
- **Publishing:** only by hand, with the workflow "Publish test version". It builds `claude/night`.
- **Two Supabase projects,** one per app, so that each can be changed or deleted alone.

## Task 1, base (23 December 2026)

- **No upload yet** (done with task 5). Until then the screen showed only the five examples, so there was no dead button.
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
- **A standby only counts for a partner that is down** (changed in task 9, see there).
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

## Task 4, check and correct (23 December 2026)

- **The examples still run without a stop at the check step,** because the specification wants them to go from start to fix without manual work. The editor opens with "Check the drawing" at the top of the plant screen. A drawing from task 5 or 7 should open `#/check/...` first.
- **A corrected example gets its own address** (`#/plant/my-skid`), the example itself stays as it is. The corrections are kept in the browser (since task 6 in IndexedDB) and survive a closed tab.
- **Every correction derives the dependencies again** with `derive()`. Prepared explanations (`why`) are dropped as soon as a connection, type or machine changes, because they may no longer be true.
- **The path of a line is worked out by itself** (`route()` in `app/edit.js`): few corners, around machines. Corners cannot be drawn by hand. Moving a machine pulls its lines along.
- **A deleted machine leaves its lines with an open end,** marked "to look at". A deleted line takes its valves with it. Everything can be undone.
- **The connection (port) is chosen by itself** from the type of machine and the flow direction, and can be changed in the list.
- **Only errors stop the building of the plant.** Open ends and unknown symbols are only marked. The type "Not known" (`generic`) is drawn as a box with a question mark, with an assumed typical life of 8 years.
- **Typical life can be changed per machine** (new field `mtbf` in the graph). It is not yet possible for valves, and the assumed flow of a service has no field, because nothing in the app shows it.
- **The marks in the editor are blue and ink, never red,** also for errors, because the specification keeps red for failures.
- **With a finger the drawing scrolls,** except on the selected machine (changed in task 8, see there).
- **If a machine beside another one is added or deleted, the assumed share of the others is reset,** because it was meant for the group as it was. Otherwise the last of two filters would only carry 70 %. To change: `resetShares()` in `app/edit.js`. If the machines are still too weak, the editor says so and the plant screen shows the lower output.
- **After a wrong type the old connections come back** if the type is chosen again. If they have to be guessed on a machine with two circuits, the editor asks to check them.
- **In a list the keyboard choice counts after Tab or Enter,** a choice with the mouse at once.

## Task 7, prepared AI reading (23 December 2026)

- **Model:** `claude-opus-5-6`, medium effort. To change: the secret `AI_MODEL`, or `request()` in `supabase/functions/read-drawing/model.js`.
- **Limits:** 5 drawings per visitor and 10 for everybody per day (30 until the credit was known), 5 MB per picture, one reading at most 130 seconds. To change: secrets, see `docs/SETUP_KI.md`.
- **Visitors without an account may use it,** because the specification says that everything except saving works without one. A visitor is counted by a hash of the address that changes every day. To change: `verify_jwt` in `supabase/config.toml`.
- **The browser puts every picture on a white 16:9 sheet of 2560 × 1440.** That is the largest size the model sees without scaling, so its positions fit the sheet exactly. To change: `WIDTH` and `HEIGHT` in `app/read-picture.js`.
- **The function takes PNG and JPEG only.** A PDF page has to be turned into a picture in the browser first, because positions on a PDF cannot be traced back reliably.
- **The model only describes the drawing.** Services and dependencies are derived by our own code afterwards. Broken references, double tags and missing pipe sizes are repaired and listed as uncertain, never silently.
- **The answer starts at once with spaces,** because Supabase cuts a silent connection after 150 seconds. Errors after that point come with status 200 and `{ "error": … }`.
- **The function says what a reading took** (`usage`: model, tokens in and out, one entry per attempt) and which model it uses. Anybody can see that, it is not a secret. To change: `usageOf()` in `model.js`.
- **The check script counts too high rather than too low.** Before every reading it adds the most a reading can cost, a full answer that is declined and then given again by a stand-in model. That is 1.31 dollars, so it stops once about 0.69 dollars are spent, although 2 are allowed. A reading without a number counts as the most possible and ends the run. So does an error that does not come from the function itself, because the AI can have started by then. If the script stops early, it shows the command for the remaining examples. To change: `BUDGET`, `PRICES` and `mostOf()` in `scripts/ai-check.mjs`.
- **The guide downloads `main`** (since 23 December, evening, before that `claude/night`). To change: the links in `docs/SETUP_KI.md`.
- **No upload button yet.** It belongs to task 5, together with the other files.

## Task 6, accounts and saving (23 December 2026)

- **What is open stays in the browser, "Save" puts a copy where it belongs:** into the account, or without one into this browser. An example becomes a plant with an address of its own, a plant that was saved before is replaced. With two devices, or two tabs with the same plant, the last one to save wins. Change `save()` in `app/work.js`.
- **An accepted standby machine is saved as a normal part of the plant,** a proposal that was not taken is not saved.
- **The drawing goes to the account only with a tick, off by default.** Without it the drawing stays in the browser it was opened in, because the editor needs it, and the app says so. It is removed there at sign-out. On other devices Redline then draws a clean sheet from the plant. For the examples there is no question, their drawings belong to the app. Unticking and saving deletes it from the account.
- **Whoever signs out leaves no open plant behind.** Other tabs start again, and the same happens when a session ends in another way, at the latest when the app is opened again, so unsaved corrections are lost then. Without a network the app cannot tell and leaves them. Plants saved in the browser without an account stay, and can be moved to an account. Change `app/account/index.js`.
- **What was open before signing in stays open,** so that somebody can try first and create an account to save it.
- **Links in emails work in another browser too** (the "implicit" way of Supabase). The other way, PKCE, is stricter but only works in the browser that asked. Change `flowType` in `app/account/supabase.js`.
- **Limits:** 100 plants per account, 1 MB each, 100 drawings of 10 MB each (PNG, JPEG, WebP, SVG), passwords from 8 characters. Change them with a new migration, the numbers in `app/storage/supabase.js` and `SHORTEST` in `app/screens/account.js`.
- **A secret key in `VITE_SUPABASE_PUBLISHABLE_KEY` stops the build,** see `vite.config.js`.
- **New packages:** `@supabase/supabase-js`, loaded only when Supabase is connected, and `fake-indexeddb` for tests.

## Task 5, machine-readable files (23 December 2026)

- **One new package, `pdfjs-dist` (Mozilla, Apache-2.0).** It opens PDF files in the browser and is only loaded when somebody picks a PDF. SVG and JSON are read with our own code, so that a file can never run anything. To change: `app/files/`.
- **Plans are read by their geometry, not by layers or symbol libraries.** SVG and PDF both become plain lines, shapes and texts. `app/files/plan.js` finds machines, lines, valves, bubbles and arrows in them, `app/files/kinds.js` guesses the machine type from name, tag and shape. So it does not matter which program drew the plan. The price: it is made for simple plans with up to about 15 machines, at most 40 symbols.
- **What is a guess is listed in the check step.** For example a flow direction without an arrow, or a pipe size. Missing sizes become DN 80, with one note for the whole plan if there are more than three.
- **The marks follow the uploaded drawing, the plant follows its nozzles.** A machine in Redline has fixed connections, so a line can run differently in the plant than on the drawing. `drawn` keeps the original place for the marks (`app/drawn.js`). It is dropped as soon as a line is changed.
- **Things Redline has no type for:** a boiler becomes a heat exchanger with a note. Water treatment with an inlet becomes a filter, because the existing type is a source without an inlet. Engines, flares, turbines and homogenisers stay "Unknown symbol", and the check step asks.
- **What the plant is for** is guessed when nothing leaves the drawing, as in closed loops. A note says so.
- **Only the first page of a PDF is read**, with a note. Limits: 40 MB for PDF and pictures, 12 MB for SVG and JSON, and 6 seconds of searching. Above that there is a message.
- **Photos and scans** are recognised by content. If AI reading is switched on, the app first says that the picture goes to an AI service, and sends it only after "Send and read". Otherwise the plant can be built by hand on top of the picture.
- **JSON export** is a link on the plant screen. It holds the plant without the proposed standby machine and without the drawing.
- **Names keep their capital letter inside a sentence** if they are not English ("Add a standby Rohwasserpumpe"). `src/names.js` holds the list of English words.

## Upload, after the independent check (23 December 2026)

- **What is not understood is said, even if that means more questions.** A tag without a symbol, a size without a line, a name that does not fit its tag, a pale or dashed pipe: all of these are listed in the check step. To change: the calls of `doubt()` in `app/files/plan.js` and the notes in `app/files/kinds.js`.
- **Dashed or very pale lines that lead from a machine to somewhere count as pipes,** with a question. Lines at instruments and valve drives do not. To change: `faint` in `app/files/plan.js`.
- **A tag that is there twice gets a number,** "P-3 (2)", so that no line ends at the wrong machine.
- **The end of a name decides about the type.** A "Boiler feed pump" is a pump. If the name contradicts the letter of the tag, the name wins and the check step asks.
- **Two outlets of one tank that lead through equal machines to the same place count as one,** so the machines back each other up or share the work, instead of all being needed.
- **The way out of a reactor is the product,** not its jacket, unless a jacket is drawn or a line is named like one (steam, cooling water).
- **Files are read in a web worker,** `app/files/plan.worker.js`.
- **A PDF with several pages asks which page to read,** with small pictures of the first 12, further pages by number. Only one page is read, plants over several pages are not joined. To change: `SMALL` in `app/files/index.js`, `choosePage()` in `app/screens/upload.js`. This replaces "Only the first page of a PDF is read" in task 5.
- **If a name speaks of two machines, the tag decides** ("V-31 Reactor product separator" is a vessel). If the tag does not help, the last word counts and the check step asks.

## Task 9, several failures (23 December 2026)

- **One failure stays as simple as before:** the next click on another machine still replaces the failed one. "Stop another one too" makes the next click add to it. From two failures on, every further click adds one, and a click on a failed part starts only that part again. To change: `toggle()` in `app/plant-view.js`.
- **A standby only steps in for a partner that is down or runs worse than the standby could,** and only as much as it can carry. Before, it added its capacity to the whole group, so a third chiller seemed to make up for a missing cooling tower. That gave wrong results with several failures. An accepted standby keeps this role (new field `reserve` on the machine, `spare` on the group). To change: `delivers()` in `src/engine/sim.js`.
- **Several fixes come one after the other.** One button always offers the standby that helps next. If the output stays low, the text names what is still down. Parts without a second machine (valves) are named as well. Which one is next: `app/repair.js`.
- **"Take the standby out" takes out only the latest one,** also after several failures.
- **The ranking still looks at every part alone,** not at pairs. All failed parts are kept in the list so that they can be started again.
- **A standby is never placed on top of another machine on the sheet.** If there is no free spot, there is no automatic fix. That is the case for V-502 in "Hydrogen electrolysis" once V-501 has a standby. To change: `suggestStandby()` in `app/standby.js`.

## Task 8, errors, phone, speed (23 December 2026)

- **A finger moves only the machine that is selected.** Tap it first, then drag. Everywhere else the finger scrolls the page. To change: `.ed-grip` in `app/check.css` and `down()` in `app/sheet-view.js`.
- **Every plant chooses the side it is shown from,** out of seven angles between -14 and -50 degrees. -32 is preferred, another one wins if clearly less is hidden. To change: `VIEWS` in `app/adapter.js`.
- **When the browser takes the 3D view away, the page is loaded again** with a button, not by itself, so that it cannot go round in circles. A standby that was not saved is lost.
- **Without WebGL there is no flat replacement for the result,** only the editor. To change: the message in `app/screens/plant.js`.
- **A small window shows seven labels at most,** a phone five. Labels that find no free place are left out. To change: `SMALL_LABELS` and `PHONE_LABELS` in `app/plant-view.js`.

## Independent check (23 December 2026)

- **An open line end counts as leading outside the drawing,** also without a text at it. So a plant can show 100 % although a machine was deleted, for example the condenser pump in "Data center cooling". The editor lists every such end with this assumption. To change: `opens()` and `reaches()` in `app/dependencies.js`.
- **A pipe that leads back to the inlet of the same machine is no way around it.** A pump with such a return line stops the plant when it fails, a closed valve in the return line does not. Only a pipe from inlet to outlet is a bypass, so the direction of the flow counts. A return line that runs around several machines in a row is still treated as a loop: a valve in it counts as needed. To change: `recyclesOf()` in `app/dependencies.js`.
- **Equal machines with their own inlet from outside can replace each other,** for example two pumps in two wells or two compressors that each take in air. Equal means: the same pump or compressor (without one: the same machines in the row), and the same text at the inlet apart from a number at its end ("Well 1" and "Well 2"), or no text at all. Redline then asks "Can P-1 run the plant alone?". Different texts, such as "Acid" and "Water", pipes from two other sheets or units, gases such as "CO 2", and tanks that are each filled from outside, also through a pump, stay different streams, and both are needed. To change: `source` in `work()` and `alike()` in `app/dependencies.js`.
- **Ways that meet in the pipe that is the goal** count like ways that meet in front of a machine. Before, all but one of them counted as harmless there.
- **A plan whose product leaves through the second side of a heat exchanger** gets that open pipe as its output. For the test plan `steam` this is "Warm air". Before, no output was found there and the boiler was assumed, with a note in the editor. The output can be changed there under "Where it arrives".

## Task 10, polish (23 December 2026)

- **A label far from its machine is worse than no label.** In 3D it may stand up to 88 pixels above its machine, on the drawing 44. The failed machine and the standby always have one. To change: `LABELS`, `FLAT_LABELS`, `LABEL_FAR` and `FLAT_FAR` in `app/plant-view.js`, the search for a place is `near()` in `src/tags.js`. The website does not use this.
- **Which labels fit is decided once,** and again only when the view or the failure changes, so that the slow movement of the camera does not make them blink.
- **On the flat drawing red shades mark what stands still,** the dashed frame marks what failed, as on the website. To change: `drawMarks()` in `app/plant-view.js`.
- **The flat drawing is only drawn again when something changes,** and once a second to be safe. The same holds in 3D with reduced motion. To change: `still()` in `src/scene/stage.js`.
- **Drawings, editor and plant are loaded after the first screen,** in the background. To change: `LATER` in `app/main.js`.
- **"Stop another one too" is now "Stop another too",** so that it fits beside "Start again".

## Task 5, reading own drawings, second part (23 December 2026)

- **Heat exchangers are asked about rather than guessed.** The way through is taken without a question only if position and labels do not contradict each other, or if both labels name supply and return of one medium. A few right readings are asked about too. To change: `portsFor()` and `sameStream()` in `app/files/plan.js`.
- **65-PP-108 is a line of DN 65** if at least three numbers with the same letters and different sizes stand on the drawing. With a single letter like P or W one of the sizes has to be 65, 80, 125 or 150, and a machine with the same letter and no number in front has to be on the drawing, except for W like water, because 10-P-101 is mostly pump 101 in area 10. To change: `coded` and `isLine` in `sort()` in `app/files/plan.js`.
- **Water treatment with a way in is calculated as a filter,** and the check step says so. To change: the end of `guessType()` in `app/files/kinds.js`.

- **In a drawing of your own a stopped machine says what it waits for,** "Waits for feed pump", because the flows there have no names. The examples keep their prepared names, such as "No condenser water". To change: `reasons()` in `src/failure.js`.

## Signing out (23 December 2026)

- **Signing out waits up to 8 seconds** for what is still being saved, deleted or moved. If that fails, the person stays signed in, reads what is missing, and can press "Sign out anyway". Reason: on a shared computer nothing may get lost or stay behind without a word. To change: `LAST_WAIT` in `app/account/index.js`.
- **Where a plant is saved is fixed at the click,** see `desk()` in `app/storage/index.js`. Every write that takes several steps has to use it.
- **On the flat drawing a label is left out rather than put on another machine.** To change: `onSheet()` in `src/tags.js`.
- **On a phone the second row of the ranking makes room for "Why"** during a failure. To change: `drawWhy()` in `app/plant-view.js`.

## What the drawing does not say, asked in the check step (23 December 2026)

- **Every question brings its answers,** and `answer(graph, question, value)` in `app/dependencies.js` writes one into the graph. An assumed answer has a frame, a given one is filled, a click on the framed one confirms it without changing a number. To change: `questions()` in `app/screens/check.js`.
- **Three or more equal machines:** "How many of these 3 does the plant need?". Without an answer all are needed, except P-101A, P-101B, P-101C, where one is spare. If two are enough, the loss of one costs nothing.
- **Machines with pipes of different sizes** share the work by the area of their pipes, with nothing to spare. Equal ones carry 120 % together, as before. To change: `bySize()`.
- **Different streams that meet** (in a pipe, a tank or at the inlets of a machine) are all needed until someone says otherwise: both, one is enough, each brings a part (by pipe size), or only one of them. The prepared examples count as answered, all are needed there.
- **Water that is added to a closed loop** counts as needed until the question is answered. That shows too much loss rather than too little.
- **A drawn way around a machine or a row of machines** lets the plant run without them, with a question. A thinner pipe carries only a part, below 5 % it counts as none. A valve with a full pipe around it stays harmless without a question.
- **A pipe that only brings a part of the flow back into a tank** does not stop the plant, with a question. If there is another tank on that way it is not decided like this, because that tank may be the source.
- **Several product tanks or outlets with the same name and another number** ("Product tank 1", "Truck 2") share the output, with a question. Tanks with different names that both say product, storage or output are asked about, but only the goal counts until then.
- **Answers about ways and streams** are kept in `answers` in the graph, by the tags of their machines. They follow a new name and are asked again when one of the machines is gone.
- **Not solved: return pipes inside other pipes around.** Two cases still show too little loss. A return pipe that ends in the feed pipe of a tank with two inlets makes the pump before it look harmless. A return pipe together with a pipe around the machines before the pump makes the pump look bypassed, the question about it names a pipe that is none. Both were like that before. A first attempt for the second case made other parts look harmless, so it was taken back. To change: `recyclesOf()` in `app/dependencies.js`.
- **Not solved: steam or cooling water that runs through several heat exchangers in a row.** If the first one fails, the next one keeps its steam.

## Look of the plant in 3D (23 December 2026)

- **Posts under high pipes are not on the drawing.** They are only there so that no pipe floats, nobody can stop them and they do not count. To change: `supports()` in `app/adapter.js`.
- **High pipes come down to about 5 metres before they cross the plant,** as in a real one. That also took away the triangle over the distillation column. To change: `RACK` and `BEND` in `app/adapter.js`.
- **The plant always fills the free part of the screen,** so a small plant looks as large as a big one. To change: `frame()` in `app/plant-view.js`.

## Check the drawing, second round (23 December 2026)

- **Each uncertain point has its own answers,** for example "Turn it around" instead of only "It is right". The app recognises them by the text of the point. To change: `answers()` in `app/edit.js`. A new text without an entry there gets "It is right" and "Change it".
- **An answer settles only its own point.** A field that is changed by hand still settles every doubt about that part, because whoever corrects it has looked at it. To change: `change()` in `app/screens/check.js`.
- **An open line end can be confirmed ("It goes on outside").** It then gets the text "Open end" and is no longer listed. The calculation is the same.
- **Pulling a line moves one straight piece, both ends stay connected.** Free corners were left out, because the plant has only level and upright pipes. Own drawings where our symbol has its connection on another side can only be pulled under "Corrected". To change: `bendable()` and `bend()` in `app/edit.js`.
- **After "Turn it around", another type or another pairing, the marks stay on the printed line,** because the drawing has not changed. To change: `onPaper()` in `app/edit.js`.
- **In a plan built by hand the product arrives where the plant ends at the moment,** until somebody chooses the place. A choice is kept in the plant as `goalBy`.
- **On a phone the drawing comes closer to what is selected** (up to 2.4 times), and goes back to the whole drawing in the list. To change: `NEAR` in `app/sheet-view.js`.

## Showing the repository and the demo (23 December 2026, evening)

- **`main` shows the finished state,** taken over from `claude/night` without rewriting anything. Reason: visitors open `main` first.
- **The demo for Windows brings its own small web server,** `demo/server.ps1`, for the PowerShell that is part of Windows. So nothing has to be installed and no internet is needed. The browser does not run the app from a plain file. The built demo is not in the repository, `npm run demo` makes it. To change: `demo/` and `scripts/demo.mjs`.
- **The morning report was taken out of the repository,** it was a personal note. What works, what is open and what was not verified stays in `docs/STATUS.md`.

## The new plant model (26 December 2026)

- **The old app keeps its drawing graph for now.** `src/model/bridge.js` translates both ways, so reading, screens, 3D and failures can move to the new format one at a time. To change: delete the bridge once nothing imports it.
- **Ids are random,** so an id is never used again after its part was deleted. Tags stay what is printed and can be missing or double.
- **A run of pipes goes on where it fits best:** flow direction first, then the same line number, then the same size, then straight ahead. To change: `suits` in `src/model/plant.js`.
- **Lines of the old graph never branch off each other in a circle,** the old 3D stage cannot build that. A ring main leaves the ring at its last consumer. Where nothing else works, `toGraph` leaves one end open. To change: `runsOf` in `src/model/plant.js`, `walk` in `src/model/bridge.js`.
- **The check reads `plant.schema.json` itself** instead of adding a library to the app. A test compares it with a complete validator. To change: `mismatches` in `src/model/check.js`.
- **Sentences of the old reader become doubt codes in one place,** `MEANS` in `src/model/bridge.js`. A sentence that is not listed gets the code `other` and keeps its text. The new reader should write codes itself.
- **An old graph has no real pipe size where DN 80 was assumed.** Such a value is stored as `typical` with `sure` 0.3.

## New 3D view (26 December 2026)

- **Open:** replace the old 3D stage at once, or put the new one beside it. **Chosen:** beside it, at `#/3d/<id>`, because the failure simulation depends on the old stage. **Change:** once `src/failures/` exists, feed its states into `Twin.states()` and let `#/plant` use the new view.
- **Open:** what a failure drawing over 127 parts shows. **Chosen:** a button that opens the new 3D view (`app/screens/plant.js`). **Change:** remove that branch.

## Plan reader for real drawings (26 December 2026)

- **Open:** replace the first reader or keep both. **Chosen:** both. The first one is exact on simple plans, where the new one is weaker. **Change:** `WEAK` in `app/files/understand.js`.
- **Open:** what to do with hundreds of doubts on a large sheet. **Chosen:** doubts about a machine are shown one by one, each other kind once with how often. **Change:** `summed` in `src/read/plan-graph.js`.
- **Machines named alike with a letter (P-101A, P-101B)** are a group in which one is the spare. The app still asks whether one can run alone and marks its answer as assumed. **Change:** `group` in `src/read/index.js`.
- **A plant of more than 127 parts** first loses hand valves, those without a tag first. **Change:** `fit` in `src/read/plan-graph.js`.
- **A header with two open ends** starts or ends at one of its branches, because the old 3D view cannot build it. **Change:** `headers` in `src/read/plan-graph.js`.
- **A full sheet for the AI service** may answer with up to 48,000 tokens. One reading then costs at most 1.01 $, with the fallback model 2.51 $, and `scripts/ai-check.mjs` stops at 5 $ per run. **Change:** `max_tokens` in `supabase/functions/read-drawing/model.js`, `BUDGET` in the script.

## New flow and panel (27 December 2026)

- **Open:** whether to show the check step after an upload. **Chosen:** no. The plant opens at once, Redline decides what is unclear and lists it beside the plant. **Change:** `location.hash` in `app/screens/upload.js`, back to `checkLink(id)`.
- **Open:** what a click on a machine does. **Chosen:** it picks the machine and shows its card; stopping is a button. **Change:** `select` in `app/plant-view.js`.
- **Open:** which size limit the upload box names. **Chosen:** none. "About 15 machines" no longer fits the reader, and no other figure was measured. **Change:** the text in `app/screens/upload.js`.
- **Open:** a long plant name on a phone. **Chosen:** it ends in dots, as before intended. **Change:** `.plant .lab-l h1` in `app/upload.css`.

## New failure calculation (27 December 2026)

Lives in `src/failures/`. The app uses it through `app/outage.js`.

- **Open:** what a valve does whose position is not drawn. **Chosen:** a way around a controlled valve and a drain are shut, everything else is open. **Change:** `asked` in `src/failures/net.js`.
- **Open:** what the plant is for. **Chosen:** every delivery that is not waste, a drain or a utility on its way back, plus users of heat or water. **Change:** `purposeOf` in `net.js`.
- **Open:** machines named A and B. **Chosen:** one is spare. A dosing pump's stream counts hardly at all. **Change:** `groupsOf`, `DOSE` in `net.js`.
- **Open:** how a flow divides. **Chosen:** by the pipe sizes of the branches behind it. It is reported as assumed.
- **Open:** how long a tank lasts. **Chosen:** shown only where volume and flow are written, and taken as half full. **Change:** `LEVEL` in `src/failures/index.js`.
- **Open:** the AI evaluation without a key. **Chosen:** function `judge-failures`, off. It uses the daily counter of reading drawings, one call costs about 0.40 $ at most (about twice if the fallback model repeats it), and prepaid credit without top-up is the real limit. **Change:** `supabase/functions/judge-failures/`.

### The app on the new calculation (27 December 2026)

- **Open:** standby machines in the new calculation. **Chosen:** they are left out of it, and a healthy one makes its failed partner count as running again. **Change:** `standIns` in `app/outage.js`.
- **Open:** a machine that carries more than its share. **Chosen:** not modelled, two chillers that are both needed give 50% each (before: 60%). A machine that is too weak for its task still limits the output. **Change:** `addGroups` and `whole` in `app/outage.js`.
- **Open:** flows that meet, where somebody answered in the editor that one is enough or that one is not needed. **Chosen:** the new calculation follows the answer. Unanswered flows count by their pipe size. **Change:** `streams` in `src/failures/net.js` and `app/outage.js`.
- **Open:** decisions the new calculation does not read (ways around a machine, small side vessels, flows that meet). **Chosen:** they are no longer asked beside the plant, the calculation says what it assumes instead. **Change:** `decisionsOf` in `app/decisions.js`.
- **Open:** what counts as the weakest point. **Chosen:** as before, the share lost times how often this type of machine fails. Hand valves are not ranked.
- **Open:** a flow that comes back to where it has been, where a fresh feed joins it. **Chosen:** the plant lives on the feed. A pump called "dosing" or "metering" adds little. **Change:** `joinsOf` in `src/failures/net.js`.
- **Open:** a pipe between two branches with nothing on it. **Chosen:** both are one header, it flows towards wherever it is taken.
