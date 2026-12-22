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
