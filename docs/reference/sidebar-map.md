# Sidebar reference

The signed-in sidebar is rendered from one config,
`frontend/lib/navigation/flows.ts` (#690). It shows the **Dashboard**, four
**persona flows**, and — for admins only — an **Administration** group. A
`FlowStepper` row under the top bar tells you which flow and which step the
current page belongs to. This page mirrors that config; a Jest test
(`frontend/__tests__/docs/sidebar-map.test.ts`) fails when the two drift.

| Item | Route | What it does |
|---|---|---|
| **Dashboard** | `/` | Corpus statistics, recent work, entry points to every flow (#646). |

## Ask — find and read judgments

| Step | Route | What it does |
|---|---|---|
| 1. Search Judgments | `/search` | Keyword (Meilisearch) and semantic (pgvector) search over the corpus; anonymous. |
| 2. Chat | `/chat` | RAG chat over retrieved judgments, with citations. |
| 3. Search History | `/history` | Your last 50 executed curated searches (keystroke autocomplete rows hidden; full-corpus searches are not recorded). Open one in search with its jurisdiction and extracted-field filters restored, or clear the history. A **Pin** toggle (any signed-in user) saves a search as a row of `saved_searches`; pinned searches, plus searches other users shared, are listed above the history. The retired Saved Searches page redirects here (prune plan B9). |

## Explore — cohorts and statistics

| Step | Route | What it does |
|---|---|---|
| 1. Search Extracted Data | `/search/extractions` | Filter the corpus on the 51 pre-extracted base fields (facets, NL filter, CSV export). Rows open the reader at `/documents/[id]`. |
| 2. Statistics | `/search/extractions?view=stats` | Distributions of the pre-extracted fields over the current cohort, at 10 … all. |
| 3. Research Collections | `/collections` | Named judgment sets — the working folder for a research question. |
| 4. Topic Trends | `/topics` | Popular and trending search topics. |
| 5. Compare PL / UK | `/compare` | One structured filter run against both jurisdictions side by side; saved pairs open at `/compare/[pairId]`. |

## Code — your own extraction schema

| Step | Route | What it does |
|---|---|---|
| 1. Schemas | `/schemas` | Schema library, including the base coding schema and the LLM schema builder. |
| 2. Run Extraction | `/extract` | Pick a collection and a schema, start an extraction job. |
| 3. Extraction Jobs | `/extractions` | Job list and per-job results. |

## Case — from a fact pattern to a memo

| Step | Route | What it does |
|---|---|---|
| 1. Precedent Search | `/precedents` | Describe a fact pattern; get similar judgments with matching factors. |
| 2. Reasoning Lines | `/reasoning-lines` | Lines of judicial reasoning across the selected judgments. |
| 3. Judge Fingerprint *(admin)* | `/judge-fingerprint` | Per-judge statistics. |
| 4. Argumentation Analysis *(admin)* | `/argumentation-analysis` | LLM analysis of argument structure. |

## Administration (admins only)

| Item | Route | What it does |
|---|---|---|
| Topic Modeling | `/topic-modeling` | UMAP topic map (empty until `judgments.umap_x` is populated). |
| Admin Panel | `/admin` | Users, stats, system, content. |

## Not in the sidebar

Reachable by URL or in-page link only: `/documents/[id]` (the reader — every
result row links here), the Schema Studio (`/schemas/new`,
`/schemas/[id]?view=studio`), `/settings`, `/help`, `/about`, `/changelog`.
The static PL/UK comparison is a section of `/use-cases`
(`/use-cases#dataset-comparison`), linked from the footer and the command
palette.

Retired routes answer with a permanent (308) redirect, configured in
`frontend/lib/navigation/legacy-redirects.ts`:

| Old URL | Redirects to |
|---|---|
| `/statistics` | `/search/extractions?view=stats` (query string kept) |
| `/dataset-comparison` | `/use-cases#dataset-comparison` |
| `/saved-searches` | `/history` (pinned searches live there) |

`/schema-chat` is not in that list: its page (`frontend/app/schema-chat/page.tsx`)
redirects to the matching Schema Studio view, keeping the schema id and mode.

## Header and footer links

- Guest header (`navbar.tsx`, from the `md` breakpoint up): About, Publications, Blog, Getting started. Every link is on the public route policy.
- Signed-in header: no link row (avatar only, to keep the title bar clear). Signed-in users reach these pages through the footer.
- Footer (`CompactFooter.tsx`, every app page, all labels localized): About, Team, Publications, Blog, Getting started, Datasets, Help, Changelog, Contact, Status | Privacy, Terms. Help is auth-gated, so guests do not see it. Changelog is public (#578), and Datasets points at the public `/use-cases#dataset-comparison` section, so guests see both.
