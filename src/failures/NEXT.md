# Failures: where this stands

Not finished, not reviewed, not used by the app. Do not merge into `claude/night` yet. Delete this file when it is done.

- `net.js` turns a plant into a network, `solve.js` works out how much still flows, `index.js` offers `fail`, `rank`, `pairs`, `prepare`. `sample.js` and `failures.test.mjs` are for tests: `node --test src/failures/*.test.mjs`.
- 22 of 23 tests pass. The random test fails at seed 140: the reason given for pipe `X20-X22` names a part with a later step than its own (`trace` in `index.js`, or the shortening of `why` in `explain`).
- `npm run build` and `npm test` have not been run with this.

Next, in this order:

1. Fix seed 140.
2. Several products in one plant. `purpose.at` is a list already and `outputs` gives one value each. Without a purpose `purposeOf` in `net.js` only takes the biggest pipe, it should take all consumers. Agree with Model. Touchstone: `tests/plans/heating.pdf`, where the hot water pump P4 stops the whole heating plant today.
3. Buffer times: hours until a tank is empty or full, from `volume` and `flow`, only where both are known.
4. Try it on the five examples and the test plans through `src/model/bridge.js`, and on the DEXPI sheet C01 (relief valve).
5. `text.js`: short sentences for `why`. Then the AI part as an edge function, off without a key, with a hard cost cap. Drafts lie in the project files under `redline-analyse/5-entwurf-ausfall-ki/`.
6. Wrong bypasses in today's app: `adopt()` in `app/dependencies.js` and the example data.
7. Add the tests to `package.json`, write decisions and status, have it checked by somebody else, then merge.

Known limit: where a heat exchanger inside a recycle loop couples two product streams, a partial loss can run down to zero.
