# prod-v1.5.51

> Release Notes for Version prod-v1.5.51

_Generated on 2026-12-11 from `prod-v1.5.50..HEAD` (68 commits)._

## Summary
This release includes various enhancements, bug fixes, and improvements across multiple components, focusing on resilience, onboarding, and analytics.

## Highlights
- Improved resilience with graceful fallbacks for search and extraction processes.
- Enhanced onboarding experience with new feedback mechanisms and tour improvements.
- Refined analytics tracking with new activation-funnel events.

## Enhancements
- Added graceful fallbacks for search, LLM, and extraction processes.
- Persisted tour close actions and added replay entry points in onboarding.
- Localized stats view and listed all bad aggregate fields.

## Bug Fixes
- Fixed collection pairs owner guard migration version.
- Restored CRLF line endings in various files including Dockerfile and onboarding tour files.
- Addressed issues with navigation guards in schema-chat.

## Testing Improvements
- Expanded test coverage for collections, onboarding, and resilience features.
- Added contract tests for nightly e2e-live workflow and various components.

## Accessibility Improvements
- Fixed heading levels and focusable regions in schema fields table.
- Enhanced accessibility for detail pages and scroll regions.

## Source Commits
- `469dab16` fix(db): give collection_pairs owner guard its own migration version
- `9badd2aa` test(collections): mock next/navigation in AddToCollectionPicker tests
- `948f478f` fix(collections): use public useRouter in AddToCollectionPicker
- `6f0d5320` fix(docs): keep reasoning-lines endpoint table contiguous
- `b0bed26e` test(search): expect human-readable gender chip label in list-view spec
- `7ca5f488` refactor(models): split app.models into domain package
- `b885be35` test(models): add app.models package split contract
- `24a83d4f` fix(resilience): restore crlf, add limited-results notice, flush sse errors
- `e492443b` test(search): cover search_unavailable mapping and db_fallback notice
- `d833dd11` feat(resilience): add graceful fallbacks for search, llm and extraction
- `e75ffd13` test(resilience): add failing tests for graceful fallbacks
- `2ce75dea` fix(e2e): drop duplicate email fill in loginViaUI
- `edb0f325` ci(e2e): add nightly live playwright workflow
- `786c3f10` test(extractions): gate search list view in route-contract suite
- `d0680ba0` test(ci): add contract tests for nightly e2e-live workflow
- `d98c7952` test(search): add route-contract spec for extractions list view
- `d0f9edf4` perf(backend): offload sync supabase calls in feedback and dashboard
- `9dfd4f2c` test(backend): assert feedback and dashboard supabase calls run off-loop
- `39a48b33` test(collections): assert view collection action navigates
- `dba19a20` style(onboarding): restore crlf line endings in tour files
- `b01a86ec` fix(collections): spa-navigate toast action and reuse created collection on retry
- `dff47057` test(collections): cover picker retry after failed add
- `7ffa1ac6` feat(compare): pair csv export, one-sided notice and review follow-ups
- `f1e34050` feat(onboarding): persist tour close, add replay entry points, thumbs feedback tables
- `9dd83977` feat(history): restore filters on re-run, pin to saved searches, honest counts
- `41e3d03d` feat(precedents): add continue actions for selected precedents
- `4040c7d9` feat(schema-generator): run schema test on the real extractor
- `aeada57c` test(schema-generator): cover real extractor in schema test route
- `23ead5f4` test(onboarding): cover first-login tour, quickstart links, thumbs feedback
- `a95d0071` test(compare): red tests for #730 compare follow-ups
- `b9f9c123` test(precedents): cover continue actions and reasoning-lines filter
- `000de68a` test(history): cover history list, re-run, pin and clear
- `2248f459` test(e2e): drop tautological fallbacks and unverified chat assertions
- `fe11065d` test(e2e): cover review findings on inert assertions
- `b9612b55` fix(sentry): restore dockerfile crlf endings
- `39575353` feat(sentry): wire release, scrubbing and source maps for prod
- `b9837fe2` test(sentry): cover prod hardening gaps for backend and frontend
- `1ee1b8d9` test(e2e): replace flaky boolean probes with web-first assertions
- `cc999e64` feat(stats): localize stats view, list all bad aggregate fields
- `17f80e74` test(stats): cover #720 stats follow-ups
- `0b3ddfe1` test(e2e): guard against flaky boolean-probe expects
- `35878a9a` feat(nav): add blog and onboarding links and schema create chooser
- `0d8bf45d` test(e2e): remove assertions that cannot fail
- `2dc8df21` test(nav): cover header/footer links and schema create chooser
- `12a47147` test(e2e): guard against assertions that cannot fail
- `61eba5b7` fix(schema-chat): guard global-chrome navigation via a shared store
- `c385db3e` test(schema-chat): cover shared navigation guard store and guarded callers
- `02ea7186` fix(gdpr): reject deletion requests that would erase nothing
- `873d4d04` test(gdpr): require data types for non-full deletion requests
- `50aed43f` feat(gdpr): add deletion request settings section and admin queue
- `b6e87c88` fix(analytics): measure session_ended from the tab-session start
- `f4b70a9b` test(analytics): session_ended duration spans the tab session
- `7328f60e` chore(i18n): keep CRLF in login form, neutral wording in reset notice
- `3e10c327` feat(analytics): add activation-funnel events
- `942da196` chore(i18n): route auth forms through the auth namespace
- `ac841d48` test(gdpr): cover deletion request submit, process and status flow
- `8a09ad4c` refactor(schema-chat): guard navigation without patching the router
- `d4d3bbc9` test(analytics): cover activation-funnel events
- `3bfdf821` test(i18n): cover polish rendering of the auth forms
- `adade4b3` test(schema-chat): cover navigation guard without router patching
- `068415db` test(extractions): update stale double-poll comment after #600
- `9d732a07` feat(schemas): ask for at most 25 schema fields and log overruns
- `347b7d27` feat(schemas): drop placeholder and analyst-note fields, collapse _raw_text variants
- `f6186adb` feat(schemas): unify generated schema fields and drop bookkeeping
- `1957ea7f` test(a11y): cover detail pages and 375px scroll regions in axe spec
- `cf79bae9` fix(a11y): fix heading levels on collection, extraction and key info
- `8fd95f0c` fix(a11y): make the schema fields table scroll region focusable
- `6c2a154f` fix(a11y): name AI summary selects and hide collapsed panels from AT
