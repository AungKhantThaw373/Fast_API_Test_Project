# Stillroom

**A self-hosted writing studio for long manuscripts.**

![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![Next.js 16.4](https://img.shields.io/badge/Next.js-16.4-000000?logo=nextdotjs&logoColor=white)
![FastAPI](https://img.shields.io/badge/backend-FastAPI-009688?logo=fastapi&logoColor=white)
![PostgreSQL 18 + pgvector](https://img.shields.io/badge/PostgreSQL%2018-pgvector-4169E1?logo=postgresql&logoColor=white)
![Tests](https://img.shields.io/badge/tests-263%20backend%20%C2%B7%2065%20frontend-2ea44f)

Stillroom keeps the draft, the story bible, and the story's memory in one place.
It is built for the point where a novel stops fitting in your head: hundreds of
chapters, thousands of names, and details you know you wrote down somewhere.

It runs on your machine or your own server. There is no analytics, no
advertising, and no third-party script in the writing surface. Local embeddings
keep the manuscript index on your hardware; text generation can use Ollama or an
OpenAI-compatible provider you configure.

![Stillroom library](Docs/assets/library.png)

## What it does

- **Write without the workshop in the room.** A focused manuscript editor with
  line numbers, inline formatting, autosave, a local draft buffer, version
  history, and a conflict dialog instead of a silent overwrite.
- **Keep a story bible that matches the book.** Characters, places, objects,
  groups, aliases, facts, relationships, arcs, and open threads. The wiki shape
  is per-story, so a police procedural and a secondary-world fantasy do not have
  to share a schema.
- **Extract with approval, not autopilot.** Local or hosted models can propose
  facts and canon findings. Proposals go to a review inbox; accepted facts are
  explicit, auditable, and reversible.
- **Find the passage, not just the word.** Hybrid vector, full-text, and
  name/alias retrieval returns cited passages with chapter and line numbers.
- **Ask the story and get citations or a refusal.** Answers are assembled from
  indexed evidence, checked against exact quotes, and refused when the
  manuscript does not support them.
- **Keep the book portable.** Markdown, DOCX, EPUB, and PDF export; JSON
  backup/restore; account export and deletion; no lock-in.

![The writing desk with the story wiki open](Docs/assets/writing-desk.png)

The story bible is a first-class page, not a settings panel: entries, aliases,
facts, relationships, provenance, and review state stay connected to the prose.

![The story bible index](Docs/assets/story-wiki.png)

## How it fits together

~~~mermaid
flowchart TB
    Writer[Writer in the browser] --> Web["Next.js 16<br/>UI + same-origin /api/py proxy"]
    Web --> API["FastAPI<br/>auth, stories, wiki, search"]
    API --> DB[(PostgreSQL 18<br/>pgvector + full-text search)]
    Worker["Durable worker<br/>one per local model"] --> DB
    Worker --> Ollama["Ollama<br/>local embeddings"]
    API --> Model["Ollama or OpenAI-compatible model<br/>text generation"]
    API -. queues jobs .-> DB
~~~

The API never performs long AI work inside a browser request. Chapter reindexing,
story-bible scans, and continuity scans are durable jobs. That is why the worker
is a required part of the local setup, not an optional extra.

## Quick start

### Prerequisites

- Python 3.12 and [uv](https://docs.astral.sh/uv/)
- Node.js 20.9 or newer and npm
- PostgreSQL 18 with the [pgvector](https://github.com/pgvector/pgvector)
  extension available (PostgreSQL 16 also works; see [versions.md](Docs/versions.md))
- [Ollama](https://ollama.com/) for local embeddings
- Optional: a local or hosted text-generation model for extraction and Ask

### 1. Database and backend

Create an empty database. The migration installs the extensions and the HNSW
index. If `createdb` is not on your PATH on Windows, create the database in
pgAdmin or the PostgreSQL SQL shell instead.

~~~bash
createdb -U postgres stillroom

cd backend
cp .env.example .env
# Edit .env: PostgreSQL password, database name, and a random JWT_SECRET.
uv sync
uv run alembic upgrade head
ollama pull nomic-embed-text
uv run uvicorn app.app:app --reload --host 127.0.0.1 --port 8000
~~~

On Windows PowerShell, use `Copy-Item .env.example .env` instead of `cp`.
Generate a secret with:

~~~bash
python -c "import secrets; print(secrets.token_hex(32))"
~~~

### 2. Worker

Open a second terminal. Indexing, story-bible scans, and continuity scans wait
for this process.

~~~bash
cd backend
uv run python -m app.worker
~~~

Run exactly one worker when it shares one local embedding model and one GPU.
The queue is safe with more, but the model is the bottleneck.

### 3. Frontend

Open a third terminal.

~~~bash
cd frontend
npm ci
npm run dev
~~~

Open <http://127.0.0.1:3000>, create the first account, and start a story. The
frontend proxies `/api/py/*` to `http://127.0.0.1:8000` by default; set
`BACKEND_API_URL` if the API lives elsewhere.

### 4. A first story

1. Create a story from the library.
2. Add a chapter, paste or write a scene, and let the worker index it.
3. Open the **Wiki** tab and add a character, a place, and an object.
4. Open **Find** in the chapter desk and search for a phrase.
5. Add a provider key or local model in **Settings → AI** if you want
   extraction and Ask. Search works without a text-generation model.

### Docker

A Compose stack is included for a server deployment. Read
[deployment.md](Docs/deployment.md) first. The stack is committed but has not
been built or run in this development environment; treat the first
`docker compose up` as an untested deployment step, not a supported installer.

## Story memory and RAG

Retrieval is deliberately local and inspectable:

- sentence-aware scene chunks with exact manuscript line ranges;
- 768-dimensional `nomic-embed-text` vectors in pgvector;
- HNSW vector search plus PostgreSQL full-text and entity/alias search;
- weighted reciprocal rank fusion, adjacent-chunk merging, and a per-chapter
  result cap;
- citations validated against the manuscript; refusal when evidence is absent;
- entity context is built, but Ask still answers from the eight nearest chunks;
  wiring the hybrid list and entity facts into Ask is open work.

Measured on the development machine:

| Corpus | Hybrid search p50 | p95 | Note |
|---|---:|---:|---|
| 12-chapter labelled set | 142.75 ms | 176.24 ms | 70 questions; quality set |
| 1,029,590 words / 6,600 chunks | 135.5 ms | 191.2 ms | 30 unique queries, idle |
| Same scale story, 30-minute soak | — | 700.7 ms | Mixed load, worker reindexing |

Retrieval quality on the small labelled set: recall@5 1.0000, MRR 0.7674,
nDCG@10 0.8259 for hybrid versus 0.9857 / 0.7667 / 0.8254 for vector-only.

**The open task is end-to-end p95 at 10,000 chunks.** The old exact scan measured
437 ms; HNSW makes the vector stage fast, but the full API path has not been
re-measured with HNSW at 10k. Until it is, do not call the 300 ms target met.
The full design, file map, evaluation commands, tuning knobs, and honest gaps
are in **[Docs/rag.md](Docs/rag.md)**.

## Project status

| Area | State |
|---|---|
| Writing desk, autosave, revisions, trash | Working and covered by tests |
| Story wiki, review inbox, arcs, threads | Working and covered by tests |
| Local AI extraction and continuity | Working with Ollama; provider-dependent |
| Search and cited Ask | Working; quality measured on a small labelled set |
| Ask uses hybrid/entity context | **Open** — currently nearest-eight vectors only |
| 10k-chunk end-to-end p95 | **Open** — needs a fresh HNSW measurement |
| 24-hour soak | **Not run** — the recorded soak is 30 minutes |
| Docker Compose | Committed, **not executed here** |
| GitHub Actions | Committed, **not run on GitHub here** |
| Real licensed-manuscript quality | **Not measured** |
| License | **Not declared** |

This is a working self-hosted application, not a hosted service with an uptime
guarantee. The [readiness audit](Docs/readiness-audit.md) lists the remaining
production gaps, including MFA, admin RBAC, a terms contract, proxy-level TLS,
and independent accessibility review.

## Repository map

~~~text
backend/
  app/
    routes/          HTTP endpoints
    services/        retrieval, indexing, chunking, AI, export, continuity
    models/          SQLAlchemy models
    eval/            labelled evaluation harness and metrics
    worker.py        durable job runner
  alembic/           schema migrations
  tests/             pytest suite
frontend/
  app/               Next.js App Router pages
  components/        editor, search, wiki, dialogs, skeletons
  lib/               API client, query keys, formatting, hooks
  scripts/           Playwright QA suites
  tests/             Vitest suite
Docs/                architecture, RAG, operations, phase records
scripts/             backup, restore, scale fixtures, doc checks
deploy/              Caddy and deployment artifacts
.github/workflows/   CI and secret scanning
~~~

## Quality gates

~~~bash
make install          # uv sync + npm ci
make lint typecheck   # ruff + eslint, pyright + tsc
make test             # 263 backend tests
make test-frontend    # 65 Vitest tests
make qa-readiness     # production shell, headers, legal pages, accessibility
make qa-outage        # API outage, retry, failed chapter switch
~~~

Browser QA must run against a production build (`npm run build && npx next
start`), not `next dev`; see [AGENTS.md](AGENTS.md) for the reason and the full
suite list. Backend tests need PostgreSQL and never call a real model.

The current tree passes backend pytest, frontend Vitest, lint, typecheck, and
`next build`. The counts above are the ones recorded in this repository, not a
promise that a future change kept them.

## Documentation

| Start here | Why |
|---|---|
| [Docs/README.md](Docs/README.md) | Index of every document |
| [Docs/architecture.md](Docs/architecture.md) | The whole system in one page |
| [Docs/rag.md](Docs/rag.md) | RAG pipeline, evaluation, performance, open work |
| [Docs/data-model.md](Docs/data-model.md) | Tables and ownership |
| [Docs/deployment.md](Docs/deployment.md) | Native and Compose deployment |
| [Docs/runbook.md](Docs/runbook.md) | Day-two operations |
| [Docs/limitations.md](Docs/limitations.md) | Product limits and honest gaps |
| [Docs/readiness-audit.md](Docs/readiness-audit.md) | Production readiness audit |

## Privacy and security

- Authentication uses an HttpOnly session cookie with CSRF protection, origin
  checks, rate limits, and revocable sessions.
- By default, local embeddings go only to Ollama on the same machine. If you
  point `OLLAMA_BASE_URL` at a remote host, or configure a hosted text model,
  that data leaves the server; the UI and [privacy.md](Docs/privacy.md) describe
  the boundary.
- The app sets no advertising or analytics cookies. Only essential cookies and
  local browser storage are used.
- Account export, typed deletion, soft-delete trash, and retention rules are
  implemented and documented in [data-retention.md](Docs/data-retention.md).
- Ownership is enforced per account, but there is no admin role or tenant-level
  isolation yet. Run one workspace per deployment; this is not a multi-tenant
  SaaS control plane.

Do not commit `.env`, API keys, or manuscript content. The repository ignores
local logs, scratch files, data dumps, and environment files; check
`.gitignore` before adding a fixture.

## Contributing

This repository is currently a solo project, but the development loop is
deliberate. The short version is below; [CONTRIBUTING.md](CONTRIBUTING.md) has
the commands, test matrix, and style rules.

1. Make one focused change.
2. Add or update the test that would catch its regression.
3. Run the relevant checks, not just the happy path.
4. Update the source document when behavior changes; do not only edit a phase
   acceptance page.
5. Preserve API paths and response shapes unless the change is explicitly a
   versioned API change.

The working notes in [AGENTS.md](AGENTS.md) contain the commands and the
environment gotchas. [build-log.md](Docs/build-log.md) is the chronological
record, including mistakes and measurements that did not pan out.

## License

No open-source license is included yet. Until one is added, the default
copyright applies: the code remains under the author's copyright, and no
permission is granted for reuse, modification, or redistribution. Add a license
before distributing the project or accepting outside contributions.

---

Stillroom is the working name. The project is self-hosted by design: your
machine, your database, your manuscript.
