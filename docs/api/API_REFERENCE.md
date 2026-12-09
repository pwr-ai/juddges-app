# API Reference

Complete API documentation for the Juddges Legal Research Platform.

## Table of Contents

- [Authentication](#authentication)
- [Base URL](#base-url)
- [Common Patterns](#common-patterns)
- [Endpoints](#endpoints)
  - [Documents](#documents)
  - [Search](#search)
  - [Chat & Q&A](#chat-qa)
  - [Collections](#collections)
  - [Extraction Jobs](#extraction-jobs)
  - [Analytics](#analytics)
  - [Schemas](#schemas)
  - [Feedback](#feedback)
  - [Health](#health)
- [Error Responses](#error-responses)
- [Rate Limiting](#rate-limiting)
- [Pagination](#pagination)

## Authentication

All endpoints require authentication using one of the following methods:

### 1. API Key Authentication

For server-to-server communication:

```http
X-API-Key: your-api-key-here
```

### 2. JWT Bearer Token

For user authentication (via Supabase Auth):

```http
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

### 3. Guest Sessions

For unauthenticated access (limited features):

```http
X-Guest-Session-Id: guest-session-uuid
```

## Base URL

**Development:**
```
http://localhost:8004/api/v1
```

**Production:**
```
https://api.juddges.app/api/v1
```

**Interactive Documentation:**
- Swagger UI: `http://localhost:8004/docs`
- ReDoc: `http://localhost:8004/redoc`

## Common Patterns

### Request Headers

```http
Content-Type: application/json
Accept: application/json
X-API-Key: your-api-key
```

### Response Format

All responses follow this structure:

```json
{
  "data": { ... },          // Response data
  "message": "Success",     // Optional message
  "status": "success"       // Status: success | error
}
```

### Timestamps

All timestamps use ISO 8601 format:

```json
{
  "created_at": "2024-02-13T10:30:00Z",
  "updated_at": "2024-02-13T10:30:00Z"
}
```

### UUIDs

All IDs use UUID v4 format:

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000"
}
```

## Endpoints

### Documents

#### List Documents

```http
GET /documents
```

List all documents with pagination and filtering.

**Query Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `limit` | integer | No | Number of results (default: 20, max: 100) |
| `offset` | integer | No | Pagination offset (default: 0) |
| `jurisdiction` | string | No | Filter by jurisdiction: "PL" or "UK" |
| `court_name` | string | No | Filter by court name |
| `date_from` | string | No | Filter by decision date (ISO 8601) |
| `date_to` | string | No | Filter by decision date (ISO 8601) |
| `sort_by` | string | No | Sort field: "date", "relevance" (default: "date") |
| `sort_order` | string | No | Sort order: "asc", "desc" (default: "desc") |

**Example Request:**

```bash
curl -X GET "http://localhost:8004/api/v1/documents?limit=20&jurisdiction=PL" \
  -H "X-API-Key: your-api-key"
```

**Example Response:**

```json
{
  "results": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "case_number": "I CSK 123/2023",
      "title": "Contract Interpretation Case",
      "summary": "Supreme Court ruling on contract interpretation...",
      "jurisdiction": "PL",
      "court_name": "Supreme Court",
      "decision_date": "2023-06-15",
      "keywords": ["contract", "interpretation", "civil law"],
      "created_at": "2024-02-10T10:00:00Z"
    }
  ],
  "total": 145,
  "page": 1,
  "per_page": 20,
  "pages": 8
}
```

#### Get Document by ID

```http
GET /documents/{id}
```

Retrieve a single document by ID with full details.

**Path Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `id` | UUID | Yes | Document UUID |

**Example Request:**

```bash
curl -X GET "http://localhost:8004/api/v1/documents/550e8400-e29b-41d4-a716-446655440000" \
  -H "X-API-Key: your-api-key"
```

**Example Response:**

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "case_number": "I CSK 123/2023",
  "title": "Contract Interpretation Case",
  "summary": "Supreme Court ruling on contract interpretation...",
  "full_text": "Full text of the judgment...",
  "jurisdiction": "PL",
  "court_name": "Supreme Court",
  "court_level": "Supreme",
  "decision_date": "2023-06-15",
  "publication_date": "2023-07-01",
  "judges": [
    {"name": "Jan Kowalski", "role": "Presiding Judge"},
    {"name": "Anna Nowak", "role": "Judge"}
  ],
  "keywords": ["contract", "interpretation", "civil law"],
  "cited_legislation": ["Civil Code Art. 65", "Civil Code Art. 353"],
  "legal_topics": ["Contract Law", "Interpretation"],
  "case_type": "Civil",
  "decision_type": "Judgment",
  "outcome": "Upheld",
  "source_url": "https://source.example.com/judgment/123",
  "metadata": {
    "language": "pl",
    "page_count": 15
  },
  "created_at": "2024-02-10T10:00:00Z",
  "updated_at": "2024-02-10T10:00:00Z"
}
```

#### Search Documents

```http
POST /documents/search
```

Search documents using text query, filters, and optional semantic search.

**Request Body:**

```json
{
  "query": "contract law interpretation",
  "filters": {
    "jurisdiction": "PL",
    "court_level": "Supreme",
    "decision_date_from": "2020-01-01",
    "decision_date_to": "2024-12-31",
    "keywords": ["contract", "interpretation"],
    "case_type": "Civil"
  },
  "search_type": "hybrid",
  "limit": 20,
  "offset": 0,
  "include_highlights": true,
  "include_similar": false
}
```

**Request Fields:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `query` | string | Yes | Search query text |
| `filters` | object | No | Filter options |
| `search_type` | string | No | "text", "semantic", "hybrid" (default: "hybrid") |
| `limit` | integer | No | Number of results (default: 20, max: 100) |
| `offset` | integer | No | Pagination offset (default: 0) |
| `include_highlights` | boolean | No | Include text highlights (default: true) |
| `include_similar` | boolean | No | Include similar documents (default: false) |

**Example Request:**

```bash
curl -X POST "http://localhost:8004/api/v1/documents/search" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: your-api-key" \
  -d '{
    "query": "contract interpretation",
    "filters": {"jurisdiction": "PL"},
    "limit": 10
  }'
```

**Example Response:**

```json
{
  "results": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "case_number": "I CSK 123/2023",
      "title": "Contract Interpretation Case",
      "summary": "Supreme Court ruling on contract interpretation...",
      "jurisdiction": "PL",
      "court_name": "Supreme Court",
      "decision_date": "2023-06-15",
      "score": 0.92,
      "highlights": {
        "full_text": [
          "...the <mark>contract</mark> must be <mark>interpreted</mark>...",
          "...principles of <mark>contract</mark> law require..."
        ],
        "summary": [
          "...ruling on <mark>contract</mark> <mark>interpretation</mark>..."
        ]
      }
    }
  ],
  "total": 145,
  "page": 1,
  "per_page": 10,
  "pages": 15,
  "search_metadata": {
    "query_time_ms": 187,
    "search_type": "hybrid",
    "embedding_time_ms": 42
  }
}
```

#### Find Similar Documents

```http
POST /documents/{id}/similar
```

Find documents similar to a given document using vector similarity.

**Path Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `id` | UUID | Yes | Document UUID |

**Request Body:**

```json
{
  "limit": 10,
  "min_similarity": 0.7,
  "filters": {
    "jurisdiction": "PL"
  }
}
```

**Example Response:**

```json
{
  "results": [
    {
      "id": "660e8400-e29b-41d4-a716-446655440001",
      "case_number": "II CSK 456/2023",
      "title": "Similar Contract Case",
      "similarity": 0.89
    }
  ],
  "total": 15
}
```

### Search

#### Semantic Search

```http
POST /search/semantic
```

Pure vector-based semantic search using embeddings.

**Request Body:**

```json
{
  "query": "dispute resolution in commercial contracts",
  "limit": 10,
  "min_similarity": 0.75,
  "filters": {
    "jurisdiction": "UK"
  }
}
```

**Example Response:**

```json
{
  "results": [
    {
      "id": "770e8400-e29b-41d4-a716-446655440002",
      "case_number": "EWCA Civ 123",
      "title": "Commercial Dispute Case",
      "similarity": 0.88,
      "excerpt": "...relevant text excerpt..."
    }
  ],
  "total": 8,
  "query_metadata": {
    "embedding_time_ms": 45,
    "search_time_ms": 120
  }
}
```

#### Get Search Facets

```http
POST /search/facets
```

Get aggregated facets for search results (counts by category).

**Request Body:**

```json
{
  "query": "contract law",
  "facet_fields": ["jurisdiction", "court_level", "case_type", "year"]
}
```

**Example Response:**

```json
{
  "facets": {
    "jurisdiction": {
      "PL": 145,
      "UK": 78
    },
    "court_level": {
      "Supreme": 45,
      "Appeal": 98,
      "District": 80
    },
    "case_type": {
      "Civil": 150,
      "Criminal": 50,
      "Administrative": 23
    },
    "year": {
      "2024": 30,
      "2023": 95,
      "2022": 78,
      "2021": 20
    }
  },
  "total": 223
}
```

### Chat & Q&A

#### Chat Endpoint (RAG)

```http
POST /chat
```

Conversational chat with retrieval-augmented generation.

**Request Body:**

```json
{
  "message": "What are the key principles of contract interpretation in Polish law?",
  "thread_id": "thread-uuid",
  "filters": {
    "jurisdiction": "PL"
  },
  "stream": true
}
```

**Request Fields:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `message` | string | Yes | User's question or message |
| `thread_id` | UUID | No | Conversation thread ID (for context) |
| `filters` | object | No | Filter documents for retrieval |
| `stream` | boolean | No | Stream response (default: true) |

**Example Request:**

```bash
curl -X POST "http://localhost:8004/chat" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: your-api-key" \
  -d '{
    "message": "What are the key principles of contract interpretation?",
    "filters": {"jurisdiction": "PL"},
    "stream": false
  }'
```

**Example Response (non-streaming):**

```json
{
  "response": "Based on Polish Supreme Court decisions, the key principles of contract interpretation include:\n\n1. **Literal interpretation**: The primary focus is on the literal meaning of the contract terms...\n\n2. **Party intent**: Courts consider the actual intent of the parties...\n\n3. **Good faith**: Interpretation must be guided by good faith principles...",
  "sources": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "case_number": "I CSK 123/2023",
      "title": "Contract Interpretation Case",
      "relevance": 0.92
    }
  ],
  "metadata": {
    "model": "gpt-4",
    "tokens_used": 450,
    "retrieval_time_ms": 120,
    "generation_time_ms": 2300
  }
}
```

**Streaming Response:**

When `stream: true`, the response is sent as Server-Sent Events (SSE):

```
data: {"type": "token", "content": "Based"}
data: {"type": "token", "content": " on"}
data: {"type": "token", "content": " Polish"}
...
data: {"type": "sources", "sources": [...]}
data: {"type": "done"}
```

#### Question Answering

```http
POST /qa
```

Direct question answering with document context.

**Request Body:**

```json
{
  "question": "What is the statute of limitations for contract disputes?",
  "context_filters": {
    "jurisdiction": "PL",
    "keywords": ["statute of limitations", "contract"]
  }
}
```

**Example Response:**

```json
{
  "answer": "According to Polish Civil Code, the general statute of limitations for contract disputes is 6 years...",
  "confidence": 0.89,
  "sources": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "case_number": "I CSK 123/2023",
      "excerpt": "...relevant excerpt..."
    }
  ]
}
```

### Collections

#### List Collections

```http
GET /collections
```

List all document collections for the authenticated user.

**Example Response:**

```json
{
  "collections": [
    {
      "id": "880e8400-e29b-41d4-a716-446655440003",
      "name": "Contract Law Cases",
      "description": "Important contract law decisions",
      "document_count": 15,
      "created_at": "2024-02-01T10:00:00Z",
      "updated_at": "2024-02-13T15:30:00Z",
      "pair": null
    }
  ],
  "total": 5
}
```

`pair` is `null` unless the collection is one side of a PL/UK pair (see
[Collection Pairs](#collection-pairs) below), in which case it is
`{ "id": "uuid", "name": "Fraud", "role": "PL", "partner_collection_id": "uuid" }`
— best-effort (`null` on a transient lookup failure rather than a failed
request).

#### Create Collection

```http
POST /collections
```

Create a new document collection.

**Request Body:**

```json
{
  "name": "My Research Collection",
  "description": "Collection of cases for my research project",
  "document_ids": [
    "550e8400-e29b-41d4-a716-446655440000",
    "660e8400-e29b-41d4-a716-446655440001"
  ],
  "tags": ["research", "contract-law"]
}
```

**Example Response:**

```json
{
  "id": "990e8400-e29b-41d4-a716-446655440004",
  "name": "My Research Collection",
  "description": "Collection of cases for my research project",
  "document_count": 2,
  "created_at": "2024-02-13T16:00:00Z"
}
```

#### Get Collection

```http
GET /collections/{id}
```

Get collection details with all documents.

**Example Response:**

```json
{
  "id": "880e8400-e29b-41d4-a716-446655440003",
  "name": "Contract Law Cases",
  "description": "Important contract law decisions",
  "documents": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "case_number": "I CSK 123/2023",
      "title": "Contract Interpretation Case",
      "added_at": "2024-02-01T12:00:00Z"
    }
  ],
  "document_count": 15,
  "created_at": "2024-02-01T10:00:00Z",
  "updated_at": "2024-02-13T15:30:00Z"
}
```

#### Create Collection From Filter

```http
POST /collections/from-filter
```

Create a collection from every judgment matching a base-schema filter (server
resolves and bulk-adds the ids — no client-side paging). Full RPC/response
contract, error codes and the shared filter-key semantics are documented in
[Base-schema filter API](../reference/base-schema-filter-api.md).

**Request Body:**

```json
{
  "name": "UK sentencing appeals 2023",
  "description": "Optional, ≤1000 chars",
  "filters": { "jurisdiction": ["UK"], "decision_date": { "from": "2023-01-01", "to": "2023-12-31" } },
  "text_query": "sentencing guideline"
}
```

**Example Response (201):**

```json
{
  "collections": [
    {
      "jurisdiction": null,
      "collection": {
        "id": "990e8400-e29b-41d4-a716-446655440004",
        "user_id": "770e8400-e29b-41d4-a716-446655440001",
        "name": "UK sentencing appeals 2023",
        "description": "Optional, ≤1000 chars",
        "created_at": "2024-02-13T16:00:00Z",
        "updated_at": "2024-02-13T16:00:00Z"
      },
      "added_count": 42
    }
  ],
  "total_matched": 42,
  "pair_id": null
}
```

**Errors:** `400 INVALID_COLLECTION_ID` (`filters.collection_ids` has a
non-UUID entry), `404 COLLECTION_NOT_FOUND` (`filters.collection_ids`
references a collection the caller does not own), `400 FILTER_EMPTY` (filter
matches nothing), `413 FILTER_TOO_LARGE` (above
`SAVE_FROM_FILTER_MAX_DOCUMENTS`, default 5000), `503
DATABASE_UNAVAILABLE`.

**PL/UK pair:** add `"split_by_jurisdiction": true` to create `"<name> — PL"`
and `"<name> — UK"` from the same filter and link them as a pair. The
response then has two `collections` entries (`jurisdiction` set), a non-null
`pair_id`, and `ignored_filter_keys: ["jurisdiction"]` when the request
carried a jurisdiction filter (it is dropped — the split replaces it). The
cap and `FILTER_EMPTY` apply per side (`detail.jurisdiction` names it); if
either side or the pair insert fails, every collection created in the call is
rolled back. `name` is whitespace-stripped before validation and storage; in
split mode it is limited to 200 characters (`422` otherwise) because the pair
row is `CHECK`ed at 200 and each side's collection name gets a 5-char suffix.

#### Collection Pairs

```http
GET /collections/pairs
GET /collections/pairs/{pair_id}
DELETE /collections/pairs/{pair_id}
```

Read back or unlink PL/UK pairs created by `POST /collections/from-filter`
with `split_by_jurisdiction: true`. `DELETE` removes the pair row only — both
collections are kept. Full model in
[Base-schema filter API](../reference/base-schema-filter-api.md).

**Example Response (200):**

```json
{
  "id": "aa0e8400-e29b-41d4-a716-446655440010",
  "user_id": "770e8400-e29b-41d4-a716-446655440001",
  "name": "Fraud, suspended sentence",
  "filters": { "appellant": ["offender"] },
  "text_query": "fraud",
  "created_at": "2026-09-21T10:00:00Z",
  "updated_at": "2026-09-21T10:00:00Z",
  "sides": [
    { "jurisdiction": "PL", "collection_id": "990e8400-e29b-41d4-a716-446655440004" },
    { "jurisdiction": "UK", "collection_id": "990e8400-e29b-41d4-a716-446655440005" }
  ]
}
```

**Errors:** `404` when the pair does not exist or is not the caller's.

#### Compare (PL/UK)

```http
POST /compare/facets
POST /compare/export
GET /compare/pairs/{pair_id}
GET /compare/pairs/{pair_id}/export
```

Side-by-side PL/UK value distributions for base-schema fields. Requires
`Authorization: Bearer <JWT>`. Full field-registry, tier and coverage
semantics, and the CSV column dictionary are documented in [Base-schema
filter API](../reference/base-schema-filter-api.md).

**`POST /compare/facets` — Request Body:**

```json
{
  "filters": { "sentence_serve": ["custody"] },
  "text_query": "fraud",
  "fields": ["appeal_outcome", "sentence_serve"]
}
```

`filters`/`text_query` are the same `BaseSchemaFilters` shape as `POST
/extractions/base-schema/filter`; `fields` is optional (defaults to every
comparable base field, up to `MAX_FIELDS` = the registry size — a longer
list fails request validation with `422` before any other check runs). A
`jurisdiction` key in `filters` (e.g. carried in from a
`/search/extractions` permalink) is stripped server-side and reported in
`ignored_filter_keys`; `collection_ids` is not stripped, it is
ownership-checked instead (see errors below).

**Example Response (200):**

```json
{
  "jurisdictions": ["PL", "UK"],
  "totals": { "PL": 153, "UK": 200 },
  "fields": [
    {
      "field": "sentence_serve",
      "label": "Sentence served",
      "source": "base",
      "kind": "enum_array",
      "coverage": {
        "PL": { "covered": 118, "total": 153, "ratio": 0.7712 },
        "UK": { "covered": 179, "total": 200, "ratio": 0.895 }
      },
      "tier": "partial",
      "missing_in": [],
      "values": [
        { "value": "custody", "counts": { "PL": 40, "UK": 60 }, "shares": { "PL": 0.339, "UK": 0.3352 } }
      ]
    }
  ],
  "ignored_filter_keys": [],
  "filters": { "sentence_serve": ["custody"] },
  "text_query": "fraud",
  "pair": null
}
```

**Errors:** `422` (`fields` longer than `MAX_FIELDS`), `400 UNKNOWN_FIELD`
(`fields` names a non-comparable field), `400 INVALID_COLLECTION_ID` / `404
COLLECTION_NOT_FOUND` (`filters.collection_ids` malformed or not owned),
`500 COMPARE_FAILED`, `503 DATABASE_UNAVAILABLE`.

**`POST /compare/export`** — same request body as `/compare/facets`; returns
a long-format CSV (`Content-Type: text/csv; charset=utf-8`, UTF-8 BOM,
`Content-Disposition: attachment`, `X-Rows-Count` header). One row per
(field, value, jurisdiction): `field, value, jurisdiction, count, share,
coverage, covered, total, source` (`source` is `base` here).

**`GET /compare/pairs/{pair_id}`** — no request body; the comparison runs
over the pair's own two collections. Response is `POST /compare/facets`'s
shape plus `pair` (`{id, name, pl_collection_id, uk_collection_id}`) and,
when both collections' newest successful extraction job ran the same
schema, `extension` (`{schema_id, schema_name, source, jobs, totals,
fields}`); otherwise `extension_reason` explains why (`no_jobs`,
`no_job_pl`, `no_job_uk`, `schema_mismatch`, `schema_not_found`,
`extension_failed`). `filters` in the response is
`{"collection_ids": [pl_id, uk_id]}`. Judgments are bucketed into PL/UK by
their own `jurisdiction`, not by the collection they sit in. **Errors:** `404` (pair not found/not the
caller's), `500 COMPARE_FAILED`, `503 DATABASE_UNAVAILABLE`.

**`GET /compare/pairs/{pair_id}/export`** — CSV of a saved pair, same format and
headers as `POST /compare/export` (`Content-Disposition` filename
`compare_pair_<date>.csv`), with the base rows first and then the extension
schema's rows (`source = schema:<id>`). Same `404` / `500` / `503` as the pair
view. The 500 bodies of the compare and results endpoints carry a fixed
message; the underlying error is logged only.

#### Natural-Language Filter

```http
POST /extractions/base-schema/nl-filter
```

Translate a plain-language question (English or Polish) into the structured
`{filters, text_query}` payload accepted by `POST
/extractions/base-schema/filter` and `POST /collections/from-filter`. Opt-in
"paste your question" shortcut on `/search/extractions` — it only pre-fills
the filter form for review, it never runs a search or creates a collection
itself. Requires `Authorization: Bearer <JWT>`. Model, prompt rules and date
semantics are documented in the ["NL filter generator" section of the
Base-schema filter API reference](../reference/base-schema-filter-api.md#post-extractionsbase-schemanl-filter).

**Request Body:**

```json
{ "query": "kobiety skazane za oszustwo z wyrokiem w zawieszeniu, PL i UK, 2015–2024" }
```

**Example Response (200):**

```json
{
  "filters": {
    "offender_gender": ["gender_female"],
    "convict_offences": ["fraud"],
    "sentences_received": ["suspended sentence"],
    "jurisdiction": ["PL", "UK"],
    "decision_date": { "from": "2015-01-01", "to": "2024-12-31" }
  },
  "text_query": null
}
```

The output can include the same `jurisdiction`/`decision_date` core-column
keys as `POST /collections/from-filter` above. `case_type` and `court_level`
are never emitted — excluded on purpose (`NL_EXCLUDED_CORE_FIELDS`) because
the underlying data is wrong for UK criminal appeals (see
`docs/reference/APP_STATUS_2026-08-21.md` §4).

**Errors:** `422 NL_FILTER_INVALID` (the LLM produced a value outside the
allowed enums; rephrase the question), `502 NL_FILTER_FAILED` (translation
failed for another reason).

### Extraction Jobs

#### Get Extraction Job Results (paginated)

```http
GET /extractions/{job_id}/results?offset=0&limit=50&status=completed
Authorization: Bearer <supabase-jwt>
```

One page of an owned job's per-document results. Prefer this over
`GET /extractions/{job_id}` for large (corpus-wide) jobs: the page is read
inside Postgres (`get_extraction_job_results_page` RPC) from
`extraction_job_results`, a per-result table that a trigger keeps in sync with
`extraction_jobs.results`, so the whole results array is never loaded. Export
(`GET /extractions/{job_id}/export`) and the compare-pair extension tally read
the same table in keyset-paged batches.

| Query | Default | Notes |
|---|---|---|
| `offset` | `0` | `>= 0` |
| `limit` | `50` | `1..200` |
| `status` | none | `completed` (completed/success) or `failed` (failed/failure); omit for all |

```json
{
  "job_id": "11111111-2222-4333-8444-555555555555",
  "offset": 0,
  "limit": 50,
  "total": 6150,
  "filtered_total": 6100,
  "counts": {"completed": 6100, "failed": 40, "other": 10},
  "results": [
    {"collection_id": "...", "document_id": "...", "status": "completed",
     "created_at": "...", "updated_at": "...", "extracted_data": {}}
  ]
}
```

`total` and `counts` always cover every result; `filtered_total` honours
`status` and is the total to page over. Errors: `404` (unknown job, not yours,
or non-UUID id), `422` (out-of-range `offset`/`limit`, unknown `status`),
`503` (job store unavailable).

### Analytics

#### Get Statistics

```http
GET /analytics/stats
```

Get general platform statistics.

**Query Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `jurisdiction` | string | No | Filter by jurisdiction |
| `date_from` | string | No | Start date for statistics |
| `date_to` | string | No | End date for statistics |

**Example Response:**

```json
{
  "total_documents": 200,
  "by_jurisdiction": {
    "PL": 100,
    "UK": 100
  },
  "by_court_level": {
    "Supreme": 45,
    "Appeal": 85,
    "District": 70
  },
  "by_year": {
    "2024": 30,
    "2023": 80,
    "2022": 60,
    "2021": 30
  },
  "search_activity": {
    "total_searches": 1542,
    "avg_searches_per_day": 87,
    "popular_queries": [
      {"query": "contract law", "count": 45},
      {"query": "tort liability", "count": 32}
    ]
  }
}
```

#### Get Trends

```http
GET /analytics/trends
```

Get decision trends over time.

**Example Response:**

```json
{
  "trends": {
    "decisions_by_month": [
      {"month": "2024-01", "count": 15},
      {"month": "2024-02", "count": 18}
    ],
    "case_types_trend": {
      "Civil": [12, 15, 10, 18],
      "Criminal": [5, 8, 6, 9]
    }
  }
}
```

### Schemas

#### List Schemas

```http
GET /schemas
```

List all available extraction schemas.

**Example Response:**

```json
{
  "schemas": [
    {
      "id": "aa0e8400-e29b-41d4-a716-446655440005",
      "name": "Contract Elements",
      "description": "Extract key elements from contract cases",
      "version": "1.0",
      "created_at": "2024-01-15T10:00:00Z"
    }
  ],
  "total": 5
}
```

#### Generate Schema

```http
POST /schemas/generate
```

Generate extraction schema using AI.

**Request Body:**

```json
{
  "description": "Extract party names, contract type, key obligations, and dispute points",
  "example_document_id": "550e8400-e29b-41d4-a716-446655440000"
}
```

**Example Response:**

```json
{
  "schema": {
    "$schema": "http://json-schema.org/draft-07/schema#",
    "type": "object",
    "properties": {
      "parties": {
        "type": "array",
        "items": {"type": "string"}
      },
      "contract_type": {
        "type": "string"
      },
      "key_obligations": {
        "type": "array",
        "items": {"type": "string"}
      },
      "dispute_points": {
        "type": "array",
        "items": {"type": "string"}
      }
    }
  }
}
```

### Feedback

#### Submit Feedback

```http
POST /feedback
```

Submit user feedback on search results or chat responses.

**Request Body:**

```json
{
  "type": "search" | "chat" | "document",
  "rating": 1-5,
  "comment": "The search results were very relevant",
  "context": {
    "query": "contract law",
    "document_id": "550e8400-e29b-41d4-a716-446655440000"
  }
}
```

**Example Response:**

```json
{
  "id": "bb0e8400-e29b-41d4-a716-446655440006",
  "message": "Thank you for your feedback!",
  "created_at": "2024-02-13T16:30:00Z"
}
```

### Health

#### Health Check

```http
GET /health
```

Check API health status.

**Example Response:**

```json
{
  "status": "healthy",
  "version": "0.1.0",
  "timestamp": "2024-02-13T16:35:00Z",
  "services": {
    "database": "healthy",
    "redis": "healthy",
    "openai": "healthy"
  }
}
```

## Error Responses

All errors follow this format:

```json
{
  "error": "Error type",
  "message": "Human-readable error message",
  "details": {
    "field": "Additional error details"
  },
  "status_code": 400
}
```

### Common Error Codes

| Code | Type | Description |
|------|------|-------------|
| 400 | Bad Request | Invalid request parameters |
| 401 | Unauthorized | Missing or invalid authentication |
| 403 | Forbidden | Insufficient permissions |
| 404 | Not Found | Resource not found |
| 422 | Unprocessable Entity | Validation error |
| 429 | Too Many Requests | Rate limit exceeded |
| 500 | Internal Server Error | Server error |
| 503 | Service Unavailable | Service temporarily unavailable |

### Example Error Response

```json
{
  "error": "ValidationError",
  "message": "Invalid request parameters",
  "details": {
    "query": "Query must be at least 3 characters long",
    "limit": "Limit must be between 1 and 100"
  },
  "status_code": 422
}
```

## Rate Limiting

API requests are rate-limited to prevent abuse:

**Limits:**
- 100 requests per minute per IP
- 1000 requests per hour per API key

**Headers:**
```http
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 1676304000
```

**Rate Limit Error:**
```json
{
  "error": "RateLimitExceeded",
  "message": "Too many requests. Please try again later.",
  "retry_after": 60,
  "status_code": 429
}
```

## Pagination

All list endpoints support pagination:

**Request Parameters:**
```
?limit=20&offset=0
```

**Response:**
```json
{
  "results": [...],
  "total": 145,
  "page": 1,
  "per_page": 20,
  "pages": 8
}
```

**Link Header (optional):**
```http
Link: <http://api.example.com/documents?offset=20>; rel="next",
      <http://api.example.com/documents?offset=0>; rel="first"
```

---

For more information, see:
- [DEVELOPER_ONBOARDING.md](../getting-started/DEVELOPER_ONBOARDING.md) - Getting started guide
- [ARCHITECTURE.md](../architecture/ARCHITECTURE.md) - System architecture
- [Interactive API Docs](http://localhost:8004/docs) - When backend is running
