# User quickstart

A task-by-task guide for legal researchers: search, collections, custom
extraction schemas, checking citations in chat, and giving feedback. For the
screenshot walk-through of the very first session, see
[First 30 minutes](first-30-minutes.md).

## Search

1. Open **Search** (`/search`). Pick the engine with the switch above the query
   box: **Polish native** (full Polish corpus) or **Comparative** (curated PL +
   EN set with extracted fields and facets). See
   [search engines](../explanation/search-engines.md) for when to use which.
2. Type a query as you would ask a colleague. Search is hybrid: semantic
   matching and keyword matching are combined.
3. Narrow results with the filters (court, date, and, in Comparative mode,
   jurisdiction and language).
4. Open a result to read the full judgment.
5. Use the thumbs on a result to say whether it was relevant.

## Collections

1. Open **Collections** (`/collections`) and create a collection.
2. Add judgments from search results or from a judgment page.
3. Collections persist across sessions and are the input for extraction runs.

Saving annotations on a judgment is not available yet.

## Custom extraction schemas and jobs

1. Open **Schemas** (`/schemas`). Start from the base coding schema
   (`/schemas/base`) or create your own in the Schema Studio (`/schemas/new`), optionally with its
   AI chat. To edit a saved schema, open it and switch to **Studio**.
2. Run an extraction over a collection ("Run extraction").
3. Follow progress and read results on `/extractions` and `/extractions/<id>`.
   Jobs run in the background; you can leave the page.

## Verify citations in AI chat

1. Ask a question in **Chat** (`/chat`) in Polish or English.
2. Each answer lists its source judgments. Open the cited judgments and check
   the quoted passage against the primary text.
3. AI output is assistance, not legal advice. Always verify against primary
   sources before relying on it professionally.

## Give feedback

Thumbs up/down appear on search results, on judgment pages (signed-in users)
and on chat answers. A thumb opens an optional comment box (up to 2000
characters). Click the same thumb again to remove it.

## Replay the tour

Use **Show tour** in the user menu (Help section), on the **Help** page, or in
**Settings** under "Getting started". The guided version of the first session
is at `/onboarding`.
