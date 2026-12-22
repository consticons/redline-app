# Tasks, in this order

1. **Base.** Checked already: `npm ci`, `npm test` (about one minute), `npm run build`, and `index.html` shows a plant in 3D. `index.html` is only a bare preview and becomes the app. `site.html` with `src/main.js` is the old website, for reference. Add one Playwright test and keep the existing tests.
2. **Whole story with examples.** Pick example → read → 3D → failure → fix. This is the minimum for the morning. Merge it before anything else starts.
3. **Dependencies.** Derive services, groups, `needs` and `stops` from the graph. Compare with `expected.json`.
4. **Check and correct.** Editor for machines, lines, types and names.
5. **Machine-readable files.** JSON, then SVG, then vector PDF. Make own test files that are not copies of the examples.
6. **Accounts and saving.** Storage module, sign-in, Supabase migrations and policies.
7. **Prepared AI reading.** Edge function, limits, mocked tests, setup guide in German.
8. **Errors, phone, speed.** Broken files, huge files, no WebGL, narrow screens.
9. **Several failures at the same time.**
10. **If time is left:** more tests, better wording, faster 3D, review of every screen against the spec. No new features.
