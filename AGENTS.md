# Stillroom — working notes for the next session

Read this first, then `Docs/build-log.md` for the chronological record.

## Where things are

| What | Value |
|---|---|
| Repo | `C:\Users\ACER\OneDrive\Desktop\AI` (still inside OneDrive; see gotchas) |
| Branch | `hardening/phase-0` (all work so far lives here) |
| Tags | `pre-hardening`, `phase-0-complete` … `phase-9-complete` |
| Backend | `backend/` — FastAPI + SQLAlchemy 2 async + Alembic + pgvector |
| Frontend | `frontend/` — Next 16, React 19, npm |
| Database | Native PostgreSQL 18 on `127.0.0.1:5432`, databases `stillroom` and `stillroom_test`, password `death373` (`backend/.env`) |
| Docs | `Docs/` (tracked; `Jupyter/`, `data/` are not). Start at `Docs/README.md`. |
| RAG guide | `Docs/rag.md` — canonical pipeline, evaluation, performance, open work |

## Commands

```bash
# psql is not on PATH on this machine
export PATH="/c/Program Files/PostgreSQL/18/bin:$PATH"

cd backend  && uv sync && uv run alembic upgrade head
cd frontend && npm ci

make dev-backend      # uvicorn app.app:app --reload --port 8000
make dev-frontend     # next dev on :3000
make worker           # durable job worker (long AI work); run exactly one
make test             # backend pytest (263 tests)
make test-frontend    # vitest (65 tests)
make qa-wiki-format   # 23 story-wiki format/section/provenance checks
make qa-phase6        # 8 Playwright local-AI checks
make qa-phase7        # 8 Playwright writing/export/accessibility suites (85 checks)
make qa-phase8        # 15 diagnostics/account-data checks
make qa-storage       # 10 storage/retention checks
make qa-readiness     # 26 production shell/header/legal/a11y checks
make qa-outage        # 12 outage/retry/chapter failure checks
make lint typecheck   # ruff + eslint, pyright + tsc
./scripts/backup.sh   # pg_dump, no Docker
./scripts/verify-backup.sh backups/<dump>  # restore into a throwaway DB
```

## Current state (verified)

- **Phase 0 complete** (`Docs/phase-0-acceptance.md`): local DB is the source of
  truth, fail-fast config, email normalization, CI workflow, backups, Makefile.
- **Phase 1 complete** (`Docs/qa-phase-1.md`): IndexedDB draft buffer, save state
  machine, idempotent saves + conflict dialog, soft delete/trash, snapshots with
  retention and diffs, startup reconciliation, `/system/status`.
- **Phase 2 complete** (`Docs/perf.md`, `Docs/worker.md`): split routers with
  response models, cursor pagination + chapter ETags, one-query story list and
  continuity retrieval, scan index + statement timeouts, durable `jobs` worker
  with `SKIP LOCKED` (no in-process AI work), request ids, `/ready`, and all
  performance targets met. Server logs now carry `request_id=` and error bodies
  include it.
- **Phase 4 complete** (`Docs/phase-4-acceptance.md`, runbook `Docs/qa-phase-4.md`):
  TanStack Query data layer with generated OpenAPI types, wiki list/detail with
  virtualised rows and provenance deep links, capture + zero-token name
  candidates, a unified review inbox (facts, merge proposals, findings) with
  batch decisions and previewable auto-accept rules, arcs (rail grouping, wiki
  filter, arc summary page), the collapsible/resizable three-tab chapter desk,
  a `Ctrl/Cmd+K` command palette, localStorage saved views, and an accessibility
  pass (12 px floor, contrast, focus traps, `aria-live`).
  24/24 Playwright checks in `frontend/scripts/wiki-qa.mjs`; perf on 1,000
  entities via `backend/scripts/seed_wiki.py` + `frontend/scripts/wiki-perf.mjs`.
- **Phase 3 complete** (`Docs/phase-3-acceptance.md`): knowledge model v2
  (`entities`, `entity_aliases`, `entity_facts`, `entity_relationships`,
  `story_events`, `story_threads`, `entity_mentions`, `canon_exceptions`,
  `chapter_meta`, `scene_meta`, `ai_usage`, `entity_merges`), an idempotent
  backfill from `story_bible_entries` that keeps UUIDs, zero-LLM mention
  extraction, merge with dry run + audit + unmerge, the wiki/inbox/exceptions
  API, canon notes in the continuity prompt, and a compatibility `/bible` view
  that also routes the old UI's writes to entities.
- **Phase 5 complete** (`Docs/phase-5-acceptance.md`): sentence-aware chunks,
  hybrid vector/lexical/name retrieval, an entity-context helper, an evaluation
  harness, the embedding bake-off, and find-in-story. The entity-context helper
  is tested but not wired into Ask or the continuity judge. The end-to-end p95
  target at 10k chunks stays open and is documented rather than hidden.
- **Phase 6 complete** (`Docs/phase-6-acceptance.md`): Ollama structured output
  with no cloud key, incremental scene extraction, deterministic continuity
  rules, per-scene evidence, durable scan jobs with progress/cancel, an AI usage
  ledger (the monthly budget guard was later removed), and cited ask-your-story.
  178 backend tests, 31 frontend tests, and 8 Playwright checks in
  `frontend/scripts/phase6-qa.mjs`.
- **Phase 7 complete** (`Docs/phase-7-acceptance.md`): CodeMirror 6 with inline
  canon marks and findings, command-palette actions and recents, a read-only
  style/line-edit panel, cited chapter and arc recaps, the four-column thread
  board with keyboard drag and required payoff, Markdown/DOCX/EPUB/PDF export
  with a wiki appendix, JSON backup/restore, and the accessibility/responsive
  pass. 190 backend tests, 47 frontend tests, and 85 Playwright checks in eight
  suites via `frontend/scripts/phase7-qa.mjs`.
- **Phase 8 complete** (`Docs/phase-8-acceptance.md`): token-bucket limits
  and lockout, double-submit CSRF plus origin checks, SSRF validation with a
  local-Ollama exception, security headers and `__Host-` cookies, revocable
  sessions and one-time password resets, audit/export/typed account deletion,
  retention docs, slow-query logging, `/diagnostics`, Dependabot/gitleaks/pip-audit/npm
  audit, a Compose stack with optional Caddy, and a verified restore drill.
- **Phase 9 complete** (`Docs/phase-9-acceptance.md`): a deterministic
  1,029,590-word fixture, resumable import, lazy per-arc canon coverage, HNSW
  chunk search, a storage/retention dashboard, and the architecture/data-model/
  runbook/privacy/limitations docs. Release drills passed on a fresh database,
  a real scale backup, all exports, and a measured 30-minute mixed soak. The
  fixture is synthetic and the longest soak is 30 minutes, not 24 hours.
- Backend: 263 tests pass, ruff and pyright clean, pip-audit clean.
- The separate draft-file library page and its upload/manage API are retired.
  Existing uploads stay in PostgreSQL and are still included in account export;
  no `/editing` page or endpoints are served.
- The library and writing desk were tightened: dashboard cards have no cover
  numbering and keep Wiki/Rename/Collection/Delete visible; chapters reorder by
  drag (or `Alt+Up/Down`) with no arrow buttons; arcs rename inline; loose
  chapters are grouped under **Unnamed**; **Full wiki** opens the whole story
  wiki from the desk, and that top-bar button is the only entry point (the old
  story-menu duplicate is gone).
- Each story owns its wiki shape in `stories.wiki_format`: editable entry types,
  section headlines, and fields under them. A field can hold any number of
  values. Section labels, field labels, hints, and values are all AI-readable. The
  default is only a starting skeleton; removing a type, section, or field never
  deletes entries or facts. Unknown types fall back to the full layout, and
  backups, extraction, field values, and provenance all read the same format.
- Configured section fields are repeatable: extraction and auto-accept keep
  differing values instead of superseding one. Unconfigured predicates keep the
  older single-value conflict flow.
- The full story wiki uses one dashboard-style dark rail: workspace navigation,
  story title, Format, coverage, and wiki links in a scrollable middle area, and
  the account/theme footer at the bottom. On the index, search, filters, saved
  views, and New entry sit in a separate right-hand panel, so the left rail stays
  navigation-only. The page is locked to the viewport, so the rail, article, and
  right panel scroll independently. Mobile keeps the compact story header and a
  collapsible filter block.
- Entry pages read as a flat article, not stacked cards. **Customise page** exposes
  each standard card as an on/off chip and lets the writer add, rename, or remove
  sections and the fields inside them. Each value has its own Edit/Remove control,
  and **Add value** keeps several entries in one field (ages 28 and 29). The key
  is fixed when a field or section is created, so renaming preserves values;
  removing a section or field hides it but never deletes facts or relationships.
  Empty fields and sections collapse in read mode and appear when customising.
  Appearances is always shown, relationships are one mixed list with a direction
  arrow (no Outgoing/Incoming columns), and the index is a flat separator list
  rather than cards. A newly added field scrolls into view and flashes, and the
  saved format is written straight into the query cache so the page updates
  immediately.
- The writing desk wiki pane reads the same story format: it uses configured type
  labels, hides disabled aliases, summary, relationships, and threads sections,
  and prints every configured section heading with all active values for each
  field. There is no separate Details or Facts card on either the page or the desk.
- AI spend is recorded, not budget-gated. The monthly budget input, `402` guard,
  `budget_usd`/`remaining_usd` response fields, and `Story.monthly_ai_budget`
  API field are gone. The legacy DB column and backup schema remain only so old
  backups still restore; usage calls, spend, tokens, and the purpose ledger stay.
- Frontend: lint, `tsc --noEmit`, `next build`, 65 vitest tests, and npm audit
  clean. Expired sessions redirect once to `/login?next=<page>` and return there
  after sign-in (5 unit tests, 2 browser checks).
- Browser QA: 8 Phase 7 suites / 85 checks, 15 Phase 8 checks, 10 Phase 9
  storage checks, 7 canon-coverage checks, 23 wiki-format checks, 26 readiness
  checks, and 12 outage checks against the production build.
- Production-readiness audit (`Docs/readiness-audit.md`): custom 404/500,
  skip link and one main landmark per page, enforced production CSP/HSTS,
  private `robots.txt` + noindex, public privacy/accessibility pages, and a
  sign-up honeypot backed by the registration rate limit. MFA, admin RBAC, a
  terms contract, proxy-level TLS/DDoS/maintenance, encrypted off-site backups,
  and an independent WCAG audit remain explicit gaps, not pretend features.
- Loading states are layout skeletons, not spinner-only screens: library,
  settings, writing desk, wiki hub, and AI-provider panel each keep their
  eventual shape. `frontend/components/loading-skeletons.tsx` owns the
  variants; every region sets `aria-busy`, exposes one visually hidden
  `role="status"`, and stops its shimmer under `prefers-reduced-motion`.
- Customer-facing outages: when the API is unreachable, dashboard, settings,
  writing desk, wiki hub, and diagnostics show `ServiceUnavailable` with retry,
  not an empty page. A failed chapter switch keeps the current chapter and shows
  an inline notice. Wiki inbox, threads, entity, and arc pages also retry rather
  than claim the data is empty or gone. `lib/api.ts` exposes
  `isNetworkError`/`isServiceUnavailable` and withholds raw 5xx details.
- CI workflow is committed but has never run on GitHub. Docker is not installed
  here, so the Compose stack has not been built or run.

## Pick up here (in this order)

1. **Run the long soak** - the Phase 9 soak was 30 minutes, not 24 hours. Repeat
   it with real provider-backed models, multiple writers, and a multi-hour run
   before calling the deployment production-ready. See
   `Docs/phase-9-acceptance.md` for the exact scope.
2. **Run Docker and CI once** - both are committed artifacts, not verified
   deployments. Build the Compose stack on a Docker host and run the GitHub
   Actions workflow once before trusting either.
3. **Real-corpus quality** - the 1M-word fixture is synthetic. Measure extraction
   and retrieval quality on a licensed real manuscript and have a writer grade a
   sample.
4. **Entity-scoped exceptions** - findings carry quotes and rule/evidence ids,
   but only pattern exceptions can suppress them. Once findings know the entity
   and predicate, `canon_exceptions.matches` should also honour those scopes.
5. **Legacy `story_bible_entries`** - extraction now proposes `entity_facts`, but
   the compatibility reader remains until nothing writes the old table.
6. **Retrieval p95 at 10k** - the Phase 5 target was measured before HNSW at
   437 ms. Search at 6,600 chunks is p95 191.2 ms when idle and 700.7 ms in the
   30-minute soak; remeasure the 10k set with HNSW before treating either number
   as current. See `Docs/rag.md` for the pipeline and open-work checklist.

## Gotchas that cost time

- **`next dev` + Playwright**: the HMR websocket fails here and React never
  hydrates, so forms submit natively. Browser tests must run against
  `npm run build && npx next start` (see `Docs/qa-phase-1.md`).
- **The DeepAI preview browser** (`preview_*` tools) timed out on every snapshot in
  this environment; standalone Playwright works.
- **Alembic + asyncpg**: after `commit()`, `updated_at` (server `onupdate`) is
  expired. Serializing it raises `MissingGreenlet` — refresh or reload first.
- **`load_only(...)`** must include any column you touch later, or it lazy-loads
  outside the greenlet (this broke `get_story` when `deleted_at` was added).
- **Unique `(story_id, chapter_number)`** is a partial index over active rows;
  permutations must pass through temporary values (`chapter_order.renumber_display`
  does this in two bulk statements).
- **OneDrive** syncs `node_modules`, `.next`, `.venv`. Builds can be slow and file
  locks appear. Moving the repo to `C:\dev\stillroom` is still recommended.
- **`ACCESS_TOKEN_EXPIRE_MINUTES=30`** in `backend/.env` — sessions are short.
- **PDF page numbers need Chrome margin boxes.** `app/services/export.py` uses
  `@page { @bottom-center { content: counter(page) } }` and
  `--no-pdf-header-footer`. Current Chrome/Edge print the number; older engines
  produce a valid PDF without it.
- **Two uvicorn processes can fight over :8000** on this machine (one on
  `0.0.0.0`, one on `127.0.0.1`). After restarting, check
  `netstat -ano | grep ":8000" | grep LISTENING` for more than one PID; the
  stale socket from a killed parent can linger and answer with old code.
- **`uv run uvicorn` does not reload** in the way `make dev-backend` does when
  started with `nohup`; restart it after backend changes or the UI will 404/500
  on new routes.
- **Wiki QA must run against a build** (`npm run build && npx next start`).
  `node scripts/wiki-qa.mjs` assumes both servers are up and the API has the
  latest code.
- **Browser QA now needs CSRF.** Direct API writes must echo the `csrf` cookie
  in `X-CSRF-Token`; `frontend/scripts/qa-csrf.mjs` does this. Phase 7 shares
  one QA account and login because registration is 3/hour and login 5/15min.
  Restart the API to clear the in-process buckets between retries.
- **Supabase credentials** are preserved in `backend/.env.supabase-backup`
  (git-ignored). The live project is still reachable and was the dump source;
  `backups/supabase-data.sql` holds that data.
- Tests set `DBNAME=stillroom_test` in `tests/conftest.py` and stub background AI
  tasks; never call Ollama or a provider from a test.

## Conventions

- One task, one commit, verify before moving on (manual's rule).
- Do not rename API paths or change response shapes during a refactor task.
- New endpoints get a Pydantic response model and an ownership test.
- Migrations are additive; never edit one that has already run.
