# Stillroom web app

The Next.js front end for Stillroom: the manuscript editor, library, story wiki,
review inbox, thread board, find-in-story panel, settings, diagnostics, and
public privacy/accessibility pages.

The browser talks to the FastAPI service through a same-origin rewrite at
`/api/py/*`. That keeps the HttpOnly session cookie same-origin and avoids
CORS. The API lives in [../backend](../backend); the product-level overview is
in [../README.md](../README.md).

## Local development

The frontend needs the API on port 8000 and, for indexing, the worker.

~~~bash
npm ci
npm run dev
~~~

Open <http://127.0.0.1:3000>. If the API is elsewhere, set
`BACKEND_API_URL` before starting or building:

~~~bash
BACKEND_API_URL=http://127.0.0.1:8000 npm run dev
~~~

`BACKEND_PROXY_TIMEOUT_MS` defaults to 150 seconds and must stay above the
backend's model timeout. A slow continuity or story-bible call can finish on the
server after a shorter proxy has already cut the browser response.

## Routes

| Route | Purpose |
|---|---|
| `/` | Redirects to the dashboard when a session exists |
| `/login`, `/forgot`, `/reset` | Authentication and password reset |
| `/dashboard` | Story library, collections, search, new story |
| `/stories/[storyId]` | Writing desk and chapter editor |
| `/stories/[storyId]/wiki` | Story bible index |
| `/stories/[storyId]/wiki/[entityId]` | Entity article and provenance |
| `/stories/[storyId]/wiki/review` | Review inbox |
| `/stories/[storyId]/wiki/threads` | Thread board |
| `/stories/[storyId]/wiki/arcs/[arcId]` | Arc page |
| `/wiki` | Cross-story wiki entry point |
| `/settings` | Account, AI provider, data, appearance |
| `/diagnostics` | System status and operations |
| `/privacy`, `/accessibility` | Public policy pages |

The old `/editing` file-library page and its upload endpoints are retired.
Existing uploaded files remain in PostgreSQL and in account exports; no route
serves the library UI.

## Data and state

- `lib/api.ts` is the typed client. It owns error normalization, CSRF headers,
  timeouts, and the rule that raw 5xx details are not shown to the writer.
- TanStack Query owns server state. Query keys live in `lib/query-keys.ts`;
  mutations invalidate the smallest useful scope.
- The editor keeps an IndexedDB draft buffer so a network outage does not lose
  the current paragraph. Saves are revision-checked; a conflict opens a dialog
  instead of overwriting.
- The URL is the source of truth for story, chapter, wiki, and search filters.
  Avoid duplicating that state in a context store.
- Loading states are layout skeletons with `aria-busy` and one visually hidden
  status; they stop animating under `prefers-reduced-motion`.

## Build and test

~~~bash
npm run lint
npx tsc --noEmit
npm test
npm run build
~~~

Browser QA must run against a production build, not `next dev`:

~~~bash
npm run build
npx next start
~~~

The suites in `scripts/` expect the API on port 8000 and most need the worker.
Useful entry points:

| Command | Covers |
|---|---|
| `make qa-wiki-format` | Wiki format, sections, provenance (23 checks) |
| `make qa-phase7` | Editor, export, accessibility (85 checks) |
| `make qa-phase8` | Diagnostics and account data (15 checks) |
| `make qa-storage` | Storage and retention (10 checks) |
| `make qa-readiness` | Production shell, headers, legal pages (26 checks) |
| `make qa-outage` | API outage, retry, failed chapter switch (12 checks) |

Direct API writes in a QA script must echo the `csrf` cookie in
`X-CSRF-Token`. Registration is limited to 3 per hour and login to 5 per 15
minutes; restart the API to clear the in-process buckets between retries.

## Story memory UI

`components/story-search.tsx` is the Find tab and the Ask panel. It calls
`GET /stories/:id/search` and `POST /stories/:id/ask`, shows the query forms
used by retrieval, and links a hit back to its exact chapter line.

RAG implementation, evaluation, and performance live in the backend; the
canonical guide is [../Docs/rag.md](../Docs/rag.md). Browser coverage for this
surface is `scripts/search-qa.mjs`.

## Related docs

- [../Docs/frontend-data.md](../Docs/frontend-data.md) — data and state conventions
- [../Docs/architecture.md](../Docs/architecture.md) — full request path
- [../Docs/rag.md](../Docs/rag.md) — retrieval and cited answers
- [../Docs/readiness-audit.md](../Docs/readiness-audit.md) — production gaps
