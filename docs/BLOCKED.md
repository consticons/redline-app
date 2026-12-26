# Blocked

Things that need a login, a key or an approval.

- **AI reading needs an `ANTHROPIC_API_KEY`** (task 7). Everything around it is ready and switched off. Steps in `docs/SETUP_KI.md`. Until then it has never run against the real API. The upload with `supabase functions deploy` was not rehearsed: the tool wants a person to confirm it, even against a stand-in. Open: whether it takes along the two files outside `supabase/` (`app/drawing.schema.json`, `src/scene/types.js`).

## Plan reader (26 December 2026)

- **No key for the AI service:** reading scans and photos is not measured with the real service.
- **PID2Graph and OPEN100** (public drawings with known content) could not be downloaded, their hosts are not reachable from the build machine. Measured on DEXPI example sheets and the pilot set instead.
