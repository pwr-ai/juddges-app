# OAuth 2.1 for the MCP server: design (spike)

> **Status: design for review. Not adopted.** The proof of concept on branch
> `spike/mcp-oauth` sits behind `MCP_OAUTH_ENABLED`, which is **off** by
> default. With the flag off, `/mcp` behaves exactly as before. Part of
> wave 3 (MCP as a B2B product).

## Why

Today a caller reaches `/mcp` with a static per-user key (`jdg_mcp_...`),
generated in **Settings > MCP access** and pasted into a client config. That
works for developers. It does not work for the people we want to sell to: a
lawyer adding Juddges as a **connector** in Claude.ai or ChatGPT expects to
click "Connect", sign in on our page, approve, and be done. Both products
drive that flow with OAuth 2.1, as the MCP authorization spec describes.

Goal: OAuth sign-in for connectors, **alongside** static keys for
developers. Neither replaces the other.

## What the clients and the spec require

Sources were read on **2026-12-15**.

### MCP authorization spec (revision 2026-07-28)

Source: <https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization>
and its sub-page
<https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery>.

- The MCP server is an OAuth 2.1 **resource server**. It **MUST** publish
  Protected Resource Metadata ([RFC 9728](https://datatracker.ietf.org/doc/html/rfc9728)).
  Clients find it either from `resource_metadata` in the `WWW-Authenticate`
  header of a 401, or by probing
  `/.well-known/oauth-protected-resource/<path>` and then
  `/.well-known/oauth-protected-resource`.
- The authorization server publishes [RFC 8414](https://datatracker.ietf.org/doc/html/rfc8414)
  or OIDC discovery metadata. Clients must support both.
- Client registration, in order of preference: **Client ID Metadata
  Documents** (CIMD, SHOULD), pre-registration, or **Dynamic Client
  Registration** ([RFC 7591](https://datatracker.ietf.org/doc/html/rfc7591)).
  DCR is now marked **deprecated** and kept for backward compatibility.
- PKCE with `S256` is mandatory. Clients send `resource`
  ([RFC 8707](https://www.rfc-editor.org/rfc/rfc8707.html)) on both the
  authorization and the token request, set to the MCP server's canonical URI.
- The resource server **MUST** validate that a token was issued **for it**
  (audience). It must not accept or pass on any other token.
- A token with too few scopes gets `403` with
  `WWW-Authenticate: Bearer error="insufficient_scope", scope="..."`. A
  missing or invalid token gets `401`.
- `iss` in the authorization response ([RFC 9207](https://datatracker.ietf.org/doc/html/rfc9207))
  is SHOULD now and expected to become MUST.
- The resource server SHOULD NOT put `offline_access` in its scopes.

### Claude (claude.ai, Desktop, mobile, Cowork, Claude Code)

Source: <https://claude.com/docs/connectors/building/authentication>.

- A `401` with `WWW-Authenticate: Bearer resource_metadata="..."` is
  **required** to start sign-in. A header on a `200` is ignored.
- The metadata's `resource` must equal the URL the user typed, path
  included. Claude uses **only the first** `authorization_servers` entry.
- Claude uses CIMD only when the authorization server advertises
  `client_id_metadata_document_supported: true` **and** `none` in
  `token_endpoint_auth_methods_supported`. Otherwise it falls back to DCR.
  Claude warns that DCR registers a new client on every fresh connection.
- Redirect URIs: `https://claude.ai/api/mcp/auth_callback` for the hosted
  apps. Claude Code uses a loopback redirect on any port, for both
  `localhost` and `127.0.0.1`.
- PKCE S256 is always sent. The token endpoint must accept form-urlencoded
  requests and return `invalid_grant` for a dead refresh token. Refresh
  tokens for public clients should rotate. Discovery, registration and token
  endpoints get 10 s to answer.
- Custom connectors also support `static_headers`, where whoever adds the
  connector types in a fixed bearer token. On Team and Enterprise plans the
  Owner enters **one** credential for the whole organisation, so every member
  calls as the same user. That is the workaround available today (see
  option D), and why it is not enough.

### ChatGPT (and Codex)

Source: <https://developers.openai.com/plugins/build/auth>.

- Same contract: protected resource metadata, `resource` echoed through the
  flow, PKCE S256. Servers whose authorization-server metadata does not
  advertise `S256` are **unsupported**.
- Registration: CIMD (preferred), DCR, or a predefined client.
- `authorization_response_iss_parameter_supported: true` plus a matching
  `issuer` lets ChatGPT use a stable redirect URI.
- When the authorization server advertises OIDC scopes, ChatGPT requests them
  by default. Enterprise workspace domain restriction needs OIDC discovery and
  a UserInfo endpoint that returns `email` and `email_verified`.

Third-party summary of redirect URIs and registration modes, used only as a
cross-check: <https://casdoor.ai/blog/mcp-oauth-redirect-uris/> (2026-11-02).
ChatGPT uses `https://chatgpt.com/connector_platform_oauth_redirect` or
`https://chatgpt.com/connector/oauth/<id>`.

### Supabase Auth as the authorization server

Sources: <https://supabase.com/docs/guides/auth/oauth-server>,
<https://supabase.com/docs/guides/auth/oauth-server/getting-started>,
<https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication>,
<https://supabase.com/docs/guides/auth/oauth-server/token-security>.

- Supabase Auth can act as an **OAuth 2.1 + OIDC server**. It is in **beta**,
  on all plans, at no extra charge. Users who sign in through it count as
  MAUs, which they already are.
- Endpoints live under `https://<ref>.supabase.co/auth/v1/oauth/{authorize,token}`.
  RFC 8414 metadata is at `/.well-known/oauth-authorization-server/auth/v1`,
  and the JWKS at `/auth/v1/.well-known/jwks.json`. The issuer is
  `https://<ref>.supabase.co/auth/v1`.
- **We build the consent screen.** Supabase redirects to *Site URL +
  authorization path* (for example `/oauth/consent`) with an
  `authorization_id`. Our page shows the request through
  `supabase.auth.oauth.getAuthorizationDetails()` and calls
  `approveAuthorization()` or `denyAuthorization()`.
- DCR is a project toggle (`allow_dynamic_registration`). Pre-registered
  clients can be public (`none`) or confidential.
- Access tokens are Supabase JWTs with an extra **`client_id`** claim. The
  default `aud` is `"authenticated"`, **not** the MCP resource. A Custom
  Access Token Hook can set `aud` per client.
- Supabase recommends **asymmetric signing keys** (RS256/ES256) for OAuth,
  and requires them for OIDC ID tokens.
- **Scopes are OIDC only** (`openid email profile phone`). Per Supabase, they
  "do not control access to your database tables or API endpoints". Custom
  scopes such as `search:read` are not supported.

Open upstream issues that block or shape adoption. All were **open** when
checked on 2026-12-15:

| Issue | Effect on us |
|---|---|
| [supabase/auth#2850](https://github.com/supabase/auth/issues/2850) (PR [#2895](https://github.com/supabase/auth/pull/2895)): no CIMD support | Claude and ChatGPT fall back to DCR, so every reconnect creates a new client row and the user's "connected apps" list fills with duplicates. |
| [supabase/auth#2703](https://github.com/supabase/auth/issues/2703): loopback redirect needs an exact port match | Claude Code (ephemeral port) cannot complete sign-in. Developers keep using static keys, which is fine. |
| [supabase/auth#2820](https://github.com/supabase/auth/issues/2820): `getAuthorizationDetails` returns 400 with `resource`, `offline_access` or a public client | If this still reproduces, both connectors fail at the consent page. One later commenter reports it working on a custom domain. **This has to be tested in staging first.** |

## Options

| | A. Supabase OAuth server | B. Our own thin AS | C. Third-party AS | D. Static key as connector header |
|---|---|---|---|---|
| What it is | Turn on the Supabase feature; we build the consent page and a token hook | An authorization server inside the backend (for example Authlib), which delegates login to the existing Supabase session | Auth0 / WorkOS AuthKit / Stytch / Descope etc., federated to Supabase users | No OAuth: the lawyer pastes a `jdg_mcp_` key into the connector's header field |
| Effort | **S-M**: consent page, hook, settings flag, resource-server validation (PoC done) | **L**: authorize/token/register/CIMD endpoints, code and refresh storage, rotation, key management, `iss`, security review | **M**: integration, user linking to `auth.users`, consent branding | **None**: works today |
| Risk | Beta feature with three open issues above; we depend on its fix pace | We own a security-critical component: refresh-token theft, redirect validation, SSRF on CIMD fetch | Vendor lock-in; identity split across two systems; GDPR deletion must reach the vendor | Org-shared credential (Team/Enterprise); key copy-paste UX; keys never expire |
| Cost | $0 extra (MAU already counted) | Engineering time only | Typically per-MAU or per-connection pricing once past free tiers; verify current price lists before deciding | $0 |
| Lawyer UX | Click Connect, sign in on juddges, approve | Same | Same, but the login page may look like the vendor's unless custom-branded | Poor: generate, copy, paste a secret |
| CIMD today | **No** (falls back to DCR) | Yes, if we build it | Most vendors yes | n/a |
| Identity = `auth.users` | **Yes**, natively (`sub`) | Yes | Needs a mapping table | Yes |

## Recommendation

**Adopt A (Supabase OAuth 2.1 server), gated by a staging go/no-go test,
with B as the fallback.** Keep static MCP keys indefinitely for developers
and Claude Code.

Why: A keeps one identity system. `sub` **is** the `auth.users` id that keys,
`app_events`, quotas and GDPR deletion already use. It costs nothing, and the
consent page is a small Next.js route in our own design system. The upstream
gaps degrade A rather than break it (DCR duplicates, no Claude Code), **unless**
#2820 reproduces. That is what the staging test decides. If A fails there, B is
the fallback. We would build it with Authlib and still delegate login to
Supabase, so the identity model and the resource-server code in this spike
stay the same. Only `MCP_OAUTH_ISSUER` and `MCP_OAUTH_JWKS_URL` change. C buys
little over B for a product sold manually by invoice to a handful of firms,
and adds a second identity store to keep in sync.

Option D remains a documented stop-gap for a firm that wants Claude now and
accepts one shared seat.

## Design

### Components

```
Claude / ChatGPT ──(1) POST /mcp, no token──────────────▶ backend /mcp
                 ◀─(2) 401 WWW-Authenticate: Bearer resource_metadata=".../.well-known/oauth-protected-resource/mcp"
                 ──(3) GET metadata ─────────────────────▶ backend (RFC 9728)  ← this spike
                 ──(4) RFC 8414 discovery, DCR/CIMD ────▶ Supabase Auth /auth/v1
                 ──(5) /oauth/authorize (PKCE, resource) ▶ Supabase ─▶ frontend /oauth/consent (ours)
                 ◀─(6) code ─ (7) /oauth/token ──────────▶ Supabase (custom access-token hook sets aud)
                 ──(8) POST /mcp, Bearer <JWT> ──────────▶ backend validates via JWKS  ← this spike
```

### Principal resolution in `juddges_mcp/http.py`

Authentication stays in the transport. Tools still read the caller from
`juddges_mcp.principal` and never see a credential. The two credential kinds
are **disjoint by shape**, so each credential goes to exactly one resolver and
a failure never falls through to the other:

1. `Bearer jdg_mcp_...`: the static key path, unchanged (hash lookup, cache,
   per-key budget, `last_used_at` touch).
2. `Bearer <three-segment JWT>`, **only when OAuth is enabled**:
   `resolve_oauth_principal` in `app/core/auth_mcp_oauth.py`.
3. Anything else: `401` with no lookup, not charged to the IP budget, as today.

Token validation (all fail-closed, `None` on any failure, no token in logs):

- Signature against the issuer's **JWKS** (`PyJWKClient`, 5-minute cache),
  **RS256/ES256 only**. HS256 is refused, so `SUPABASE_JWT_SECRET` can never
  mint an MCP credential.
- `iss` equals `MCP_OAUTH_ISSUER` (default `${SUPABASE_URL}/auth/v1`).
- `aud` contains `MCP_OAUTH_AUDIENCE` (default `MCP_OAUTH_RESOURCE`). This is
  the RFC 8707 binding. A token minted for another API is rejected.
- `exp`, `iat` and `sub` are required (30 s leeway). `role` must be
  `authenticated`.
- A **`client_id` claim must be present**. Only OAuth-issued tokens carry it,
  so a first-party browser session JWT is never accepted as an MCP credential.
- Optional `MCP_OAUTH_ALLOWED_CLIENT_IDS` allowlist.

A rejected token answers `401` with `error="invalid_token"` and is charged to
the per-IP rejected-credential budget (`MCP_IP_RATE_LIMIT`), because an
unknown `kid` can force a JWKS fetch. Validation runs in a worker thread, like
the key lookup.

The resulting principal is an `AuthenticatedUser` with `id = sub`,
`mcp_auth_method = "oauth"`, `mcp_oauth_client_id`, `mcp_scopes`,
`mcp_key_id = None` and `raw_token = ""`. The bearer token is not kept.

**Key management stays JWT-of-a-session only.** `/mcp/keys` keeps depending
on `get_current_user` (a Supabase session JWT). An OAuth access token is only
ever resolved in the `/mcp` middleware. That keeps the CLAUDE.md invariant: no
MCP credential, static or OAuth, can mint or revoke keys. One hardening item
before production: `get_current_user` validates with `auth.get_user()`, which
accepts **any** live token from our project, a connector's OAuth access token
included. `/mcp/keys` is additionally behind `BACKEND_API_KEY`
(`API_KEY_PROTECTED_ROUTERS`), so a connector token alone cannot reach it. The
JWT-only routers outside that list (audit, consent, legal, admin, feedback)
would, however, accept a connector token as the user. So `get_current_user`
should **reject tokens that carry a `client_id` claim** (see Risks).

### Audience binding with Supabase

Supabase issues `aud: "authenticated"` by default and does not map
`resource` to `aud`. A **Custom Access Token Hook** sets
`aud = ["<MCP resource>", "authenticated"]` when `client_id` is present
(OAuth flow), and leaves first-party sessions alone. Keeping
`"authenticated"` in the list means PostgREST and RLS still accept the token
if it is ever used there. Without the hook, the default
`MCP_OAUTH_AUDIENCE = resource` rejects every token. That is deliberate: fail
closed. Setting `MCP_OAUTH_AUDIENCE=authenticated` together with a client
allowlist is a **weaker** escape hatch. It turns any OAuth token from our
project into an MCP credential, and is not recommended.

### Scopes

- Today one MCP scope exists, `search:read`, and it is **not enforced**
  (CLAUDE.md). The spike does not change that.
- Supabase cannot issue custom scopes. An approved grant is therefore mapped
  onto `search:read` (`DEFAULT_OAUTH_MCP_SCOPES`), the same scope every static
  key carries. If a token carries an `mcp_scopes` list claim (set by the
  token hook or by a future authorization server), that list is used instead.
- `scopes_supported` and the challenge's `scope=` are **omitted unless
  `MCP_OAUTH_SCOPES_SUPPORTED` is set**. Clients request every advertised
  scope from the authorization server, and Supabase would reject
  `search:read` as unknown. Per the spec, `offline_access` is never
  advertised by the resource server.
- Before any **write** tool ships, build enforcement in the transport: a
  required-scope map per tool, and `403 insufficient_scope` with the scope
  list on failure. Then grant `<resource>:write` only through the hook or
  the consent page (the step-up flow from the spec). Static keys and OAuth
  grants use the same scope names.

### Metering and quotas

- `mcp_tool_called` already records `user_id = principal.id`. For an OAuth
  caller that is `sub`, a real `auth.users` id, so the existing FK and the
  usage ranking work unchanged. The spike adds `auth_method` (`key` or
  `oauth`) and, for OAuth, `oauth_client_id` to the event properties, so usage
  can be split by channel and by connector. Arguments are still never
  recorded.
- Rate limit: an OAuth caller is charged to **`oauth-user:<sub>`**, one
  budget per user **across all connected clients**. A DCR client that
  re-registers on every reconnect cannot multiply the allowance. Static keys
  keep their per-key budget. Open question: should a user's keys and OAuth
  connections share one budget?
- Quotas (the wave-3 quota stream) should key on the **user**, or on the
  organisation once a user-to-firm mapping exists, never on a credential id.
  That makes OAuth and keys attribute identically.

### Consent screen UX

The frontend route sits at the Supabase *authorization path*, for example
`frontend/app/oauth/consent/page.tsx`, and is built with the editorial
primitives (`@/components/editorial`):

1. Not signed in: redirect to login and keep the `authorization_id`.
2. Show **who is asking**: `client_name`, plus the **redirect host**
   (`claude.ai`, `chatgpt.com`) in mono. DCR names are self-asserted, so a
   client whose redirect host is not on a known list gets an "unverified
   application" note.
3. Show **what it gets**, in plain Polish and English: "search the judgment
   corpus and read judgments **as you**; read-only; each tool call is
   recorded for usage and billing; you can disconnect at any time in
   Settings". No OIDC jargon.
4. Two buttons: **Allow** (`approveAuthorization`) and **Deny**
   (`denyAuthorization`). Deny is equally prominent.
5. Optional, B2B: only allow approval for accounts with an MCP entitlement
   (the invoice-sold plan). Others see "Your plan does not include AI
   connectors" with a contact link.

### Revocation

- **User**: Settings > *Connected apps* lists the user's OAuth grants and
  revokes them. This uses the Supabase grant APIs, if exposed (open
  question), or the session rows `auth.sessions.oauth_client_id`. Revoking
  kills the refresh token. The current **access token keeps working until
  `exp`** (Supabase JWT expiry, default 1 h, project-wide).
- **Operator / emergency**: remove a client from `MCP_OAUTH_ALLOWED_CLIENT_IDS`,
  or set `MCP_OAUTH_ENABLED=false`. Either takes effect on the next request
  with no wait for `exp`. A per-user Redis denylist checked in the middleware
  is a cheap follow-up if 1 h is too long.
- **Account deletion** (GDPR full deletion) must also delete the user's OAuth
  clients, grants and sessions. Supabase deletes sessions with the user, but
  DCR client rows are not per-user. Verify this.

## Proof of concept on this branch (flag OFF)

| Piece | Where |
|---|---|
| Settings, metadata document, challenge, token validation | `backend/app/core/auth_mcp_oauth.py` |
| `GET /.well-known/oauth-protected-resource[/mcp]` (404 when off) | `backend/app/mcp_oauth_metadata.py`, registered in `app/server.py` outside the `/mcp` mount and outside `API_KEY_PROTECTED_ROUTERS` |
| Resolution order, `resource_metadata` challenge on 401, per-user budget | `backend/packages/juddges_mcp/juddges_mcp/http.py` |
| `auth_method` / `oauth_client_id` in `mcp_tool_called` | `backend/packages/juddges_mcp/juddges_mcp/usage.py` |
| Tests | `backend/tests/app/test_mcp_oauth_spike.py` |

Environment (all optional; nothing changes unless the first two are set):

| Variable | Default | Meaning |
|---|---|---|
| `MCP_OAUTH_ENABLED` | off | Master switch. |
| `MCP_OAUTH_RESOURCE` | none | Canonical MCP URL as users type it, for example `https://juddges-api.augustyniak.ai/mcp`. Must be https (http only for localhost). |
| `MCP_OAUTH_ISSUER` | `${SUPABASE_URL}/auth/v1` | Authorization server issuer. |
| `MCP_OAUTH_JWKS_URL` | `<issuer>/.well-known/jwks.json` | Signing keys. |
| `MCP_OAUTH_AUDIENCE` | `MCP_OAUTH_RESOURCE` | Required `aud` value. |
| `MCP_OAUTH_ALLOWED_CLIENT_IDS` | empty (any) | Comma-separated client allowlist. |
| `MCP_OAUTH_SCOPES_SUPPORTED` | empty (omitted) | Advertised scopes. Leave empty with Supabase. |
| `MCP_OAUTH_RESOURCE_DOCUMENTATION` | none | URL placed in the metadata. |

Not in the PoC: the consent page, the token hook, Supabase configuration,
*Connected apps*, the `get_current_user` hardening, and scope enforcement.

## Rollout plan

0. **Spike (this PR).** Review the design. The flag stays off. Not for merge
   as-is.
1. **Staging go/no-go (about 1-2 days).** On a staging Supabase project:
   migrate to asymmetric signing keys, enable the OAuth server with DCR, add
   the token hook and a minimal consent page, and turn the flag on. Connect
   from Claude.ai (custom connector), ChatGPT developer mode and MCP
   Inspector. Record the result for each upstream issue above. **No-go on
   #2820 means option B.**
2. **Production beta.** Harden `get_current_user` (reject `client_id`
   tokens), ship the consent page in both languages, set
   `MCP_OAUTH_ALLOWED_CLIENT_IDS` to the clients we have seen, and invite a
   few firms. Monitor `mcp_tool_called` by `auth_method`.
3. **GA.** Add *Connected apps*, docs (`how-to/mcp-server.md` gains a
   "Connect from Claude / ChatGPT" section), and directory submissions to
   Anthropic and OpenAI. Move to CIMD once supabase/auth#2895 ships (Claude
   and ChatGPT then pick it automatically).
4. **Before any write tool**: scope enforcement and step-up (see Scopes).

## Risks

- **Beta dependency.** Supabase's OAuth server is beta, with open issues that
  hit exactly the MCP clients we target.
- **Signing-key migration is project-wide.** Moving Supabase to asymmetric
  keys affects every first-party token. The backend's optional HS256 check in
  `get_user_supabase_client` (`SUPABASE_JWT_SECRET`) must keep working during
  the rotation window, or switch to JWKS.
- **Token passthrough to our own API.** Until `get_current_user` rejects
  `client_id` tokens, a connector's token also works on the JWT-only routers
  (those not behind `BACKEND_API_KEY`) as that user.
- **Access tokens outlive revocation** by up to the JWT expiry.
- **DCR client sprawl** in `auth.oauth_clients` until CIMD lands. It needs a
  periodic cleanup.
- **Reachability.** The authorization server, the consent page and `/.well-known/*`
  on the API host must be reachable from Anthropic's and OpenAI's egress. The
  gateway must route `/.well-known/oauth-protected-resource*` to the backend.
- **`PyJWKClient` is synchronous.** It runs in a worker thread, and
  rejected-token traffic is bounded only by the per-IP budget, which needs
  `TRUSTED_PROXY` (see [Rate limits](../how-to/mcp-server.md#6-rate-limits)).
- `pyjwt[crypto]` comes in transitively through `mcp`. If OAuth is adopted,
  pin it directly in `backend/pyproject.toml`.

## Open questions for the human

1. Is production Supabase **hosted** (supabase.co) or self-hosted, and on
   which Auth version? The OAuth server needs a recent GoTrue, and a hosted
   project gets fixes for the open issues without our involvement.
2. Is a **project-wide move to asymmetric JWT signing keys** acceptable now?
   It is a prerequisite for options A and B.
3. Should OAuth connections be limited to accounts with a paid MCP
   entitlement, and where does that flag live?
4. Should a user's keys and OAuth connections **share one rate limit or
   quota budget**? The spike keeps them separate.
5. What is an acceptable **revocation latency**: the JWT expiry (1 h), or do
   we need the Redis denylist now?
6. What is the public MCP URL to use as `resource`? Is it
   `https://juddges-api.augustyniak.ai/mcp`, or a dedicated `mcp.` host? It
   has to be stable, because connectors bind tokens to it.
7. Should we accept DCR from anyone, or keep an allowlist of redirect hosts
   (`claude.ai`, `chatgpt.com`) through a hook or a periodic sweep?
8. Should we submit Juddges to the **Claude and ChatGPT connector
   directories**? A listing brings review requirements: privacy policy,
   support contact, and on Claude possibly Anthropic-held credentials.
