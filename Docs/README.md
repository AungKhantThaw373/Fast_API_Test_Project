# Documentation

Start with the [repository README](../README.md) for setup and a product tour.
This index is for finding the right document without reading the build log.

## The short list

| If you want to… | Read |
|---|---|
| Understand the whole system | [architecture.md](architecture.md) |
| Change the database or a model | [data-model.md](data-model.md) |
| Work on retrieval, search, or cited answers | **[rag.md](rag.md)** |
| Deploy or upgrade an instance | [deployment.md](deployment.md), [runbook.md](runbook.md) |
| Know what is not finished | [limitations.md](limitations.md), [readiness-audit.md](readiness-audit.md) |
| Reproduce a benchmark | [evaluation.md](evaluation.md), [rag.md](rag.md) |
| See the tested versions | [versions.md](versions.md) |

## Architecture and data

- [architecture.md](architecture.md) — processes, request path, indexing path, and
  the shape of the system.
- [data-model.md](data-model.md) — tables, relationships, ownership, and the
  story/wiki split.
- [database.md](database.md) — PostgreSQL setup, extensions, migrations, and
  connection behavior.
- [frontend-data.md](frontend-data.md) — App Router structure, query cache,
  local draft buffer, and data-fetching rules.
- [worker.md](worker.md) — durable job queue, retries, progress, and the
  single-worker constraint.

## Writing, AI, and story memory

- **[rag.md](rag.md)** — canonical RAG guide: chunking, indexing, hybrid
  retrieval, fusion, the entity-context helper, citations, evaluation,
  performance, and open work.
- [retrieval.md](retrieval.md) — Phase 5 retrieval design notes and the original
  measurements. Keep it for historical detail; use [rag.md](rag.md) for the
  current map.
- [evaluation.md](evaluation.md) — what each committed report measures and how to
  reproduce it.
- [embedding-decision.md](embedding-decision.md) — the Nomic / Qwen3 / BGE-M3
  bake-off and the migration path if the choice changes.
- [local-models.md](local-models.md) — Ollama setup, model choices, and local
  provider behavior.

## Operations

- [deployment.md](deployment.md) — native and Compose deployment, TLS, and
  upgrades. Compose is committed but has not been run in this environment.
- [runbook.md](runbook.md) — start, stop, health checks, common failures.
- [backups.md](backups.md) — backup, restore, and verification drills.
- [data-retention.md](data-retention.md) — what is kept, for how long, and what
  deletion removes.
- [privacy.md](privacy.md) — data flows, provider boundaries, cookies, and
  account export/deletion.
- [scale-import.md](scale-import.md) — the 1M-word fixture import.
- [scale-report.md](scale-report.md) — scale latency, HNSW, storage, and what the
  fixture does not prove.
- [perf.md](perf.md) — earlier endpoint performance budgets.

## Delivery and quality

These pages are **records of a phase**, not a statement that the current branch
is deployed. Read the status section of the README first.

- [phase-0-acceptance.md](phase-0-acceptance.md) — local source of truth,
  configuration, CI, backups.
- [phase-3-acceptance.md](phase-3-acceptance.md) — knowledge model v2.
- [phase-4-acceptance.md](phase-4-acceptance.md) — wiki, inbox, arcs, desk,
  command palette, accessibility.
- [phase-5-acceptance.md](phase-5-acceptance.md) — retrieval v2 and the open
  10k p95 target.
- [phase-6-acceptance.md](phase-6-acceptance.md) — local AI, structured
  extraction, continuity, cited answers.
- [phase-7-acceptance.md](phase-7-acceptance.md) — editor, recaps, threads,
  export, accessibility.
- [phase-8-acceptance.md](phase-8-acceptance.md) — security, sessions, limits,
  audit, retention.
- [phase-9-acceptance.md](phase-9-acceptance.md) — scale fixture, HNSW, soak,
  release drills.
- [phase-9-canon-coverage.md](phase-9-canon-coverage.md) — lazy canon coverage
  at scale.
- [qa-phase-1.md](qa-phase-1.md) — editor, save, trash, and reconciliation QA.
- [qa-phase-4.md](qa-phase-4.md) — wiki and inbox browser QA.
- [readiness-audit.md](readiness-audit.md) — production shell, headers, legal
  pages, and explicit gaps.
- [baseline.md](baseline.md) — the pre-hardening baseline.

## History

- [build-log.md](build-log.md) — chronological engineering record. Long by
  design; search it for a date or feature rather than reading it end to end.
- [eval/](eval/) — committed JSON reports behind the metrics. These are evidence,
  not tutorials.

## Conventions

- Use relative links so the docs work on GitHub and on disk.
- Update the source document, not only a phase acceptance page, when behavior
  changes.
- Mark measurements with the corpus, hardware, model, date, and whether the
  number is idle or under load.
- Do not turn a target into a claim. “Measured” and “intended” are different
  words.
