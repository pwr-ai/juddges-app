# prod-v1.5.57

> prod-v1.5.57

_Generated on 2026-12-26 from `prod-v1.5.56..HEAD` (36 commits)._

## Summary
This release focuses on frontend state-management cleanup, event-loop performance improvements, and a few targeted fixes across admin, auth, extraction, search, and schema studio workflows. It also includes dependency and release-process updates.

## Highlights
- Improved responsiveness by moving several broker, result-backend, Supabase, and token-verification calls off the event loop.
- Continued frontend refactors to reduce effect-driven state updates across search, chat, schemas, collections, documents, extractions, filters, and schema studio.
- Fixed schema chat behavior when session IDs change and kept the studio mounted across those updates.
- Updated dependencies to clear high npm advisories in ws, es-toolkit, and parse5.
- Changed the default release-notes model to gpt-5.4-mini.

## Performance and reliability
- Moved Celery broker and result-backend calls off the event loop in extraction and admin flows.
- Moved bearer token verification off the event loop.
- Moved sync Supabase calls off the event loop in retention and admin flows.

## Frontend state and rendering cleanup
- Enforced set-state-in-effect linting across the frontend, including lib, components, contexts, and page-level code.
- Refactored search and chat pages to remove effect-driven state updates and improve typing and restart behavior.
- Updated schemas, schema chat, collections, documents, extractions, filters, and schema studio to derive or reset state during render instead of in effects.
- Detected locale and hydration via an external store, and read saved schema studio panel sizes via an external store.

## Fixes and maintenance
- Kept schema chat mounted after session ID changes.
- Pinned loading and reset behavior for collection, document, and extraction pages in tests.
- Cleared high npm advisories in ws, es-toolkit, and parse5.
- Defaulted release notes generation to gpt-5.4-mini.

## Source Commits
- `ba56dc13` test(extraction): pin cancel audit to the successful revoke path (#145)
- `66ee5463` fix(extraction): run Celery broker and result-backend calls off the event loop (#145)
- `063010ee` test(extraction): pin Celery broker and result reads off the event loop (#145)
- `43ce5511` fix(admin): offload ingestion broker and result-backend calls (#145)
- `0839a669` test(admin): pin ingestion broker and result reads off the event loop (#145)
- `daec39ea` fix(deps): clear HIGH npm advisories in ws, es-toolkit and parse5
- `0187021c` chore(lint): enforce set-state-in-effect across the frontend (#605)
- `9d314145` fix(release): default release notes to gpt-5.4-mini
- `23ad54c9` perf(auth): verify bearer tokens off the event loop (#145)
- `23768033` test(auth): assert token verification and invite redeem run off the event loop (#145)
- `1c6febd6` perf(retention): offload sync supabase calls from the event loop (#145)
- `d9f52184` test(retention): detect sync supabase calls on the event loop (#145)
- `bb4a174e` perf(admin): offload sync supabase calls from the event loop (#145)
- `142b04c1` test(admin): assert supabase calls run off the event loop (#145)
- `70ffe7ed` refactor(search): extract typing header and pin restart on text change (#605)
- `788bf9b2` refactor(search): drop set-state-in-effect on search page (#605)
- `a633ec7e` refactor(chat): drop set-state-in-effect on chat page (#605)
- `7375142e` test(search): pin page state sync before effect refactor (#605)
- `65604756` refactor(schemas): drop setActiveLocale alias (#605)
- `96344a75` fix(schema-chat): keep studio mounted after session id changes (#605)
- `f0847e23` refactor(schemas): reset page in render, fetch without sync setState (#605)
- `a297d8c6` refactor(schemas): derive base schema locale, drop effect setState (#605)
- `443b75fb` refactor(schemas): reset detail loader during render on id change (#605)
- `2f535aca` refactor(schema-chat): derive init state instead of setState in effect (#605)
- `b375a4f7` refactor(collections): reset on id/search change during render, chain fetches (#605)
- `14ae72fc` refactor(documents): reset on id change during render, keep spinner out of mount effect (#605)
- `f8881e92` refactor(extractions): derive busy flag and row selection during render (#605)
- `7d6ece37` test(frontend): pin loading and reset behaviour of collection, document and extraction pages
- `984ee1d4` chore(lint): enforce set-state-in-effect in lib, components and contexts (#605)
- `6d02cd55` refactor(i18n): detect locale and hydration via external store (#605)
- `884c0d72` refactor(schema-studio): read saved panel sizes via external store (#605)
- `153e157a` refactor(schema-studio): auto-expand parents during render (#605)
- `03dfb7d4` refactor(schema-studio): reset field group dialog during render (#605)
- `b7d7c5a6` refactor(schema-studio): reset field editor form during render (#605)
- `b25e1463` refactor(schema-studio): sync instructions panel text during render (#605)
- `9ef13afb` refactor(filters): sync substring filter text during render (#605)
