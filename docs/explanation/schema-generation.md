# Schema generation (Schema Studio)

The Schema Studio chat calls `POST /api/schema-generator/simple`, which runs a
single LLM call in `juddges_search/chains/schema_generation.py` and returns an
OpenAI-compatible JSON Schema. The schema is later used by the information
extractor on Polish and UK judgments, and the extracted values are aggregated,
filtered and compared across judgments. That use drives the design rules below.

## Field design rules

- **Many, aggregatable fields.** A broad request should yield roughly 15-40
  fields; when extending a schema, several new fields per requested concept.
- **Preferred types:** boolean, enum, array of enums, number/integer, date
  (`"format": "date"`). Free text is avoided.
- **Decompose, do not describe.** One free-text topic becomes several
  categorical fields (e.g. `penalty_imposed`, `penalty_type`,
  `penalty_amount_pln`, `penalty_suspended`, `penalty_duration_months`).
  Free text stays only for names/identifiers, with categorical companions.
- **Enums** use domain-specific values for Polish/UK case law, plus `other` and
  `not_stated`/`unclear` where the judgment may be silent.
- **Descriptions are extractor instructions:** what to look for and what to
  return when the judgment does not say.
- **Base metadata is not duplicated** (court, date, case number, judges, ...;
  see `BASE_METADATA_FIELDS` and [JUDGMENT_FIELDS](../reference/JUDGMENT_FIELDS.md)).

## Missing values

OpenAI strict structured output requires every property to be `required`, and
the schema validator (`validate_openai_schema`), the visual editor and the
aggregation code read `type` as a single string. A nullable union such as
`["boolean", "null"]` crashes the validator (`TypeError: unhashable type`), so
it is not used (a collapse step in `validate_and_fix_schema` rewrites one if the
model emits it anyway). "Not stated" is instead expressed by:

- enums with a `not_stated` value (a `yes`/`no`/`not_stated` enum instead of a
  boolean when the judgment often does not say);
- a companion boolean (`<field>_stated`) next to numbers and dates that may be
  absent, so consumers can ignore the value when it is false.

## Output handling

The LLM runs in JSON mode (`response_format={"type": "json_object"}`, not strict
`json_schema`, because the output is itself an arbitrary JSON Schema). The
parser keeps a lenient fallback. Code, not the prompt, sets the
`x-ai-generated` marker on new fields.

## Merging with existing fields

The frontend sends each existing field as its full property definition (plus the
legacy `field_name`/`field_type`/`description` keys). The backend copies it
unchanged (minus the wrapper keys), so `enum`, `items`, `format` and nested
`properties` survive repeated chat turns; existing fields never get
`x-ai-generated`.

## Generation paths

The backend has two schema generators, each with one route family:

| Backend route | Generator | Frontend caller |
|---|---|---|
| `POST /schema-generator/simple` | Single LLM call (`juddges_search/chains/schema_generation.py`) | Schema Studio chat pane, via `/api/schema-generator/simple` |
| `POST /schemas/generate`, `POST /schemas/generate/{session_id}/refine` | Agentic, interrupt-based `schematize` graph (`app/schemas_pkg/schematize_agent.py`) | `SchemaGenerator` dialog on `/extract`, via `/api/schema-generator/chat` |

The frontend route `/api/schema-generator/chat` keeps its name for the UI, but
it forwards to `/schemas/generate*`. The backend used to expose a second copy of
the agentic generator at `POST /schema-generator/chat`; nothing called it, and
it was removed.

## Creating a schema from `/schemas`

Every "Add Schema" entry point on `/schemas` opens a chooser dialog instead of navigating directly:

- **Visual Studio** opens `/schemas/new`, the Schema Studio split view with the visual field editor (canvas) first.
- **AI Assistant** opens `/schemas/new?mode=assistant`: the same studio, with the chat input focused on arrival.
- **Or start from the base schema** links to `/schemas/base`.

## Where the studio lives

Schema Studio is a panel of the schema pages, not a route of its own:

| URL | Panel |
|---|---|
| `/schemas/new` | Blank studio |
| `/schemas/<id>` | Read-only overview |
| `/schemas/<id>?view=studio` | Studio editing `<id>` |
| `/schemas/<id>?view=studio&duplicate=true` | Studio on a copy of `<id>` (saved as a new draft) |

The "Overview / Studio" switch at the top of both panels moves between them.
The studio panel of `/schemas/<id>` sits behind the same verified schema
snapshot as the overview, so a schema the viewer cannot read fails the same
way in both.

Inside the studio, loading another schema, duplicating or starting a new one
rewrites the URL with `history.replaceState` (see `toStudioHref` in
`frontend/lib/schemas/studio-url.ts`) instead of navigating, so the editor is
not remounted and keeps its unsaved state. Leaving the studio with unsaved
changes asks first (`useSchemaNavigationInterception`, which never patches the
shared router, #612).

The old `/schema-chat` route is kept only as a redirect (307) so existing links
still work: `?schemaId=<id>` (or `?schema=<id>`) goes to
`/schemas/<id>?view=studio`, no ID goes to `/schemas/new`, and every other
parameter (`duplicate`, `mode`) is carried over.

## Testing a schema against judgments

`POST /api/schema-generator/test` runs the real `InformationExtractor` (same
`info_extraction` prompt and default model as extraction jobs) on the given
judgments and returns the extracted data per document. It is synchronous and
capped at 5 judgments per request; each request is charged one unit of the
shared `LLM_RATE_LIMIT` budget (the same bucket as `/qa` and `/chat`). The
frontend route is a plain proxy to the backend and never fabricates results.
