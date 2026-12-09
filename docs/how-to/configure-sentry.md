# Configure Sentry

Error tracking for the backend (API, Celery worker, Celery beat) and the
frontend (browser, Node server, edge). Everything is a no-op until a DSN is set.
Variable reference: [environment configuration](../reference/environment-configuration.md#sentry).

## Runtime variables

| Surface | DSN | Sample rate |
|---|---|---|
| Backend, worker, beat | `SENTRY_DSN` | `SENTRY_TRACES_SAMPLE_RATE` |
| Frontend server / edge | `SENTRY_DSN` | `SENTRY_TRACES_SAMPLE_RATE` |
| Browser | `NEXT_PUBLIC_SENTRY_DSN` | `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` |

The browser values are served at runtime by `/runtime-env.js`
(`window.__env`). Set them on the running frontend container and restart it;
no image rebuild is needed. Errors thrown before `/runtime-env.js` has run are
not captured.

## Release name

Backend and frontend resolve the release in the same order:

1. `SENTRY_RELEASE`, if non-empty.
2. `prod-v<APP_VERSION>` (the backend image bakes `APP_VERSION`; the frontend
   build gets `SENTRY_RELEASE=prod-v<version>` from `scripts/build_and_push_prod.sh`).
3. `GIT_SHA`.

Leave `SENTRY_RELEASE` empty in the prod `.env`: a stale value pins every
deploy to one release.

## Source-map upload

Done during the frontend release build, only when all of `SENTRY_AUTH_TOKEN`,
`SENTRY_ORG` and `SENTRY_PROJECT` are set (put them in `.env.release`).
`scripts/build_and_push_prod.sh` passes the token as a BuildKit secret, so it
never enters an image layer. Maps are deleted from the build output after
upload. Without the three values the build logs "source maps: skipped" and
continues.

## PII policy

`send_default_pii` is off. Events pass through an allowlist scrubber
(`backend/app/sentry.py`, `frontend/lib/sentry/scrub.ts`): only safe request
headers are kept; cookies, query strings, request bodies and user
email/IP/username are filtered; query strings are stripped from URLs;
email addresses are redacted from messages, exception values and breadcrumbs.

## Verify

Backend:

```bash
SENTRY_DSN=... ./scripts/test_sentry.sh
```

It prints the resolved release; look for "JUDDGES SENTRY SMOKE TEST" events
tagged `service=backend`.

Frontend: with the DSN set, trigger a client error in the browser and confirm
it appears with `service=frontend`, the expected release, and a de-minified
stack trace.
