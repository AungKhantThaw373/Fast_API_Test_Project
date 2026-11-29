# Stillroom API

FastAPI service for Stillroom: accounts, chapters and revisions, the story
wiki, continuity review, retrieval, cited answers, exports, backups, and
diagnostics. PostgreSQL is the source of truth; durable workers do the long AI
work.

The product overview is in [../README.md](../README.md). The retrieval guide is
[../Docs/rag.md](../Docs/rag.md).

## Layout

~~~text
app/
  app.py             application factory, middleware, lifespan
  config.py          validated environment settings
  db.py              async SQLAlchemy session and engine
  models/            SQLAlchemy models
  schemas/           Pydantic request/response models
  routes/            HTTP routers
  services/          retrieval, indexing, AI, continuity, export, jobs
  eval/              labelled evaluation harness
  worker.py          durable job runner
alembic/             schema migrations
tests/               pytest suite
~~~

## Local setup

1. Create a PostgreSQL database with pgvector available. The migration enables
   the extension and creates the HNSW index.
2. Copy `.env.example` to `.env` and set the database fields and a random
   `JWT_SECRET` of at least 32 characters.
3. Install dependencies: `uv sync`.
4. Apply the schema: `uv run alembic upgrade head`.
5. Pull the embedding model: `ollama pull nomic-embed-text`.
6. Start the API:
   `uv run uvicorn app.app:app --reload --host 127.0.0.1 --port 8000`.
7. Start the worker in another terminal: `uv run python -m app.worker`.

The worker is required for chapter indexing, story-bible scans, and continuity
scans. Run exactly one worker when it shares one local embedding model and GPU.

## Tests and checks

~~~bash
uv run ruff check .
uv run pyright
uv run alembic upgrade head
uv run pytest -q
~~~

Tests use `stillroom_test`, create their own schema state, and stub background
AI. They never call Ollama or a hosted provider. The current suite has 263 tests.

Run a focused retrieval check with:

~~~bash
uv run pytest -q tests/test_retrieval.py tests/test_chunking.py \
  tests/test_search_api.py tests/test_search_indexes.py
~~~

## Embeddings and indexing

- `EMBEDDING_MODEL` defaults to `nomic-embed-text`.
- `EMBEDDING_DIMENSIONS` is fixed at 768 until a deliberate migration adds a
  new column or table. Never put two dimensions in one vector column.
- A chapter save queues a debounced reindex job. The worker chunks the chapter,
  reuses vectors for unchanged content hashes, and replaces the chapter's
  `story_chunks` rows.
- A model change queues chapters whose `indexed_embedding_model` differs.
  Continuity ignores old-model scene vectors during the switch; hybrid search
  can see both until reindexing finishes. This is documented in
  [../Docs/rag.md](../Docs/rag.md).
- The HNSW index is global. Search filters by `story_id`, arc, entity, chapter,
  and chunk kind; iterative scanning keeps selective filters supplied.

The full pipeline, ranking weights, and evaluation commands are in
[../Docs/rag.md](../Docs/rag.md).

## AI providers and privacy

- Local embeddings go to `OLLAMA_BASE_URL`, which defaults to the machine's
  Ollama. If you point it at a remote Ollama, embeddings leave the host.
- Text generation can use Ollama or an OpenAI-compatible provider. Per-user
  provider settings are stored encrypted when
  `AI_SETTINGS_ENCRYPTION_KEY` is set; server defaults come from `.env`.
- Story-bible extraction and continuity are opt-in per story. Editing and
  indexing do not call a text-generation provider.
- Prompts and manuscript text are not logged at `INFO`. Set the `stillroom`
  logger to `DEBUG` only while diagnosing a provider, and remove the logs
  afterward.
- Provider failures are retried once for a rate limit or malformed tool call.
  Other 4xx responses are stored on the chapter and shown in scan status.

## Configuration notes

- Production refuses to boot with `APP_ENV=production` and
  `COOKIE_SECURE=false`.
- `AI_MAX_CONCURRENT_REQUESTS` (default 3) controls parallel story-bible
  extraction. Lower it on a rate-limited provider.
- `STORY_BIBLE_TIMEOUT_SECONDS` (default 180) is the background extraction
  budget; interactive model calls have a shorter timeout.
- `SLOW_QUERY_MS` logs slow SQL with the request id.
- `BACKUP_DIR` is read by `/diagnostics`; relative paths resolve from the
  repository root.
- `FRONTEND_ORIGINS` must include every browser origin that calls
  cookie-authenticated endpoints.

## Operations

- Health: `GET /health` (liveness) and `GET /ready` (database readiness).
- Jobs: inspect through `/diagnostics` or the `jobs` table. The worker recovers
  stale locks and retries with backoff.
- Backups: [../Docs/backups.md](../Docs/backups.md).
- Runbook: [../Docs/runbook.md](../Docs/runbook.md).
- Deployment: [../Docs/deployment.md](../Docs/deployment.md).
- Scale fixture and measurements: [../Docs/scale-report.md](../Docs/scale-report.md).

The retired Editing file library is no longer served. Existing uploads remain
in PostgreSQL and are still included in account exports.
