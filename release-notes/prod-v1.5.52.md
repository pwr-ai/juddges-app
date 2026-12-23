# prod-v1.5.52

> Release Notes for Version prod-v1.5.52

_Generated on 2026-12-17 from `prod-v1.5.51..HEAD` (46 commits)._

## Summary
This release includes enhancements, bug fixes, and performance improvements across various components of the application.

## Highlights
- Enforced per-tool key scopes for improved security.
- Enhanced GDPR compliance with full account deletion processes.
- Improved accessibility features across the application.

## New Features
- Enforce per-tool key scopes in MCP.
- Re-key guest search history on convert.

## Bug Fixes
- Fixed deletion of item feedback rows on full deletion for GDPR compliance.
- Resolved issues with extraction page to cancel stale fetches and keep banners dismissible.
- Fixed various accessibility issues including heading levels and focusable regions.
- Corrected ownership checks and date sanitizing in collections.

## Refactoring and Performance Improvements
- Refactored components and hooks to clear set-state-in-effect for better performance.
- Offloaded synchronous Supabase calls from the event loop to enhance blog performance.

## Testing Enhancements
- Added tests for full account erasure and guest search re-keying.
- Improved coverage for various components and hooks to ensure reliability.

## Source Commits
- `b906e07c` feat(mcp): enforce per-tool key scopes
- `260d01f5` fix(gdpr): delete item feedback rows on full deletion
- `3cf94e06` fix(app): clamp extractions page, cancel stale fetches, keep banner dismissible (#605)
- `b0be81eb` refactor(app): clear set-state-in-effect in app pages (#605)
- `72197441` test(components): cover set-state-in-effect rewrites in components/ (#605)
- `42f79716` refactor(components): clear set-state-in-effect in components/ (#605)
- `50ea4c21` test(lib): cover render-time derivation in lib hooks and components (#605)
- `2c360ddc` refactor(lib): clear set-state-in-effect in lib/ (#605)
- `350a3370` test(hooks): cover render-time derivation in hooks cleared of set-state-in-effect (#605)
- `b49984ca` refactor(hooks): derive state during render instead of deferring in effects (#605)
- `f41667ce` refactor(hooks): clear set-state-in-effect in hooks/ (#605)
- `882ef986` chore(lint): enforce set-state-in-effect in hooks/ (#605)
- `ac4de25f` test(blog): error raised in worker thread keeps the 500 mapping (#145)
- `0c5ce227` perf(blog): offload sync supabase calls from the event loop (#145)
- `b9272c38` test(blog): assert supabase calls run off the event loop (#145)
- `b4e4d3ee` fix(gdpr): supersede siblings only after erasure, log status-write failures (#963)
- `07ac04fd` test(gdpr): fix two pinned tests that contradicted ON DELETE SET NULL (#963)
- `bcbb6213` docs(gdpr): state that full deletion removes the account
- `fe7ad21c` fix(gdpr): full_deletion erases owned rows and the auth account
- `4e3a5b7a` test(gdpr): add failing tests for full account erasure (#963)
- `1816db08` fix(compose): put Celery workers on data_stack_network for Langfuse tracing (#923)
- `5c97550e` test(db): cover non-empty p_text_query in extracted filter contract
- `86f78348` fix(filters): show scalar date filter readably in active chips
- `521ef8cb` fix(filters): reject year 0000 in shared-url date bounds
- `09c60a17` fix(search): block save-as-collection on placeholder data and while open
- `58c46635` test(langfuse): clear inherited LANGFUSE_BASE_URL in the compat fixture (#923)
- `699d080a` fix(langfuse): load .env before chains, BASE_URL precedence, opt-out test default (#923)
- `67c1745a` fix(collections): non-blocking ownership check, strict date sanitising (#702)
- `cc71a613` fix(langfuse): honour ENABLE_LANGFUSE and skip placeholder keys (#923)
- `68dbf92a` fix(extractions): keep Save disabled while results refetch; trim nl at the cut (#715)
- `3add3ac2` fix(collections): canonical collection ids, audit key allowlist, drawer date ranges (#702)
- `3e3f7760` fix(extractions): guard WebKit IME Enter and surrogate-safe nl truncation (#715)
- `b0ef82e0` test(a11y): cover detail pages and 375px scroll regions in axe spec
- `765ba04a` fix(a11y): fix heading levels on collection, extraction and key info
- `2578b392` fix(a11y): make the schema fields table scroll region focusable
- `fd4a8fe6` fix(a11y): name AI summary selects and hide collapsed panels from AT
- `e24a9a0c` feat(guest): re-key guest search history on convert (#563)
- `16076819` fix(frontend): proxy fail-fast, malformed json 400, drawer reset and pruneEmpty fixes
- `9dbc4b5a` fix(collections): targeted ownership check, 503 on db error, audit without filter values
- `75993604` fix(extractions): save-dialog latch, Enter submit, nl read normalisation (#715)
- `241c1cc4` test(guest): failing tests for search re-key on convert (#563)
- `7f94ef1f` test(collections): failing tests for #701 review follow-ups (#702)
- `c663c9de` fix(precedents): skip unknown buckets in cohort headline (#742)
- `fe4ebdcf` test(langfuse): failing tests for enable switch and placeholder keys (#923)
- `d8932265` test(extractions): failing tests for #714 review follow-ups (#715)
- `b49b25ec` test(precedents): failing tests for unknown-bucket headline (#742)
