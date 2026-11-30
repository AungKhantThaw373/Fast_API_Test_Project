# Story memory and RAG

Stillroom's story memory is a retrieval-augmented generation (RAG) system for
one manuscript at a time. It answers questions such as “where did I say the
lantern was cracked?” without sending the whole novel to a model, and it gives
`Ask the story` enough grounded evidence to answer with citations or refuse.

This is the canonical guide. [retrieval.md](retrieval.md) keeps the Phase 5
design notes and raw measurements; this page explains the system as it runs
today, how to test it, and what is still unfinished.

> **Status:** find-in-story and cited answers work. Retrieval quality is measured
> on a small labelled set, and latency is measured at 6,600 chunks. The Phase 5
> target — end-to-end p95 under 300 ms at 10,000 chunks — has **not** been
> re-measured since HNSW landed. Treat that as the main open RAG task, not as a
> finished claim.

## The short version

1. A chapter is split into scenes, then into sentence-aligned chunks of roughly
   300–600 tokens with a 12% overlap.
2. Each chunk is embedded locally with Ollama (`nomic-embed-text`, 768
   dimensions), stored in PostgreSQL with pgvector, and indexed for full-text
   and entity search.
3. One search request runs three candidate lists: vector, full-text, and
   name/alias. Weighted reciprocal rank fusion combines them.
4. Adjacent chunks merge, each chapter contributes at most three results, and
   the request returns cited passages.
5. `Ask the story` embeds the question, takes the eight nearest chunks, asks the
   configured model, and refuses to answer when the evidence does not support a
   citation. It does not use the hybrid ranking or entity context; that is a
   known gap, not an accident in this description.

There is no query per scene and no LLM in the search-ranking path.

## File map

Read these in order when changing retrieval:

| File | What it owns |
|---|---|
| [backend/app/services/chunking.py](../backend/app/services/chunking.py) | Scene detection, sentence boundaries, overlap, line ranges, content hashes |
| [backend/app/services/indexing.py](../backend/app/services/indexing.py) | Debounced reindex jobs, embedding reuse, chunk/mention writes, stale-model reconciliation |
| [backend/app/services/retrieval.py](../backend/app/services/retrieval.py) | Filters, three searches, RRF, merging, chapter cap, cache, entity context |
| [backend/app/services/ask_story.py](../backend/app/services/ask_story.py) | Evidence assembly, citation validation, refusal behavior |
| [backend/app/services/continuity.py](../backend/app/services/continuity.py) | Continuity evidence and the separate model-filtered scene path |
| [backend/app/routes/search.py](../backend/app/routes/search.py) | `GET /stories/{story_id}/search` |
| [backend/app/schemas/search.py](../backend/app/schemas/search.py) | Public response and timing shape |
| [backend/app/models/story_models.py](../backend/app/models/story_models.py) | `StoryChunk`, indexes, generated FTS column |
| [backend/app/eval/](../backend/app/eval/) | Dataset loading, metrics, retrieval and continuity evaluation |
| [frontend/components/story-search.tsx](../frontend/components/story-search.tsx) | Find-in-story and Ask UI |
| [frontend/scripts/search-qa.mjs](../frontend/scripts/search-qa.mjs) | Browser QA for the retrieval surface |

Supporting evidence lives in [evaluation.md](evaluation.md),
[embedding-decision.md](embedding-decision.md), [scale-report.md](scale-report.md),
and the raw JSON under [eval/](eval/).

## Pipeline

~~~mermaid
flowchart LR
    A[Chapter save] --> B[Debounced reindex job]
    B --> C[Detect scenes]
    C --> D[Chunk on sentence boundaries]
    D --> E[Embed changed chunks]
    E --> F[(story_chunks)]
    F --> G[Vector HNSW]
    F --> H[PostgreSQL FTS]
    F --> I[Names and entities]
    G --> J[Weighted RRF]
    H --> J
    I --> J
    J --> K[Merge adjacent / cap per chapter]
    K --> L[Search results]
    F --> M[Ask: eight nearest chunks]
    M --> N[Answer with citations or refusal]
~~~

## Data model

The retrieval table is `story_chunks`. One row is one chunk, not one chapter.

| Column | Purpose |
|---|---|
| `story_id`, `chapter_id`, `chapter_number` | Ownership and stable citations |
| `scene_index`, `chunk_index` | Ordering inside a chapter |
| `chunk_kind` | Currently `scene`; the filter exists for future chunk types |
| `text` | The passage returned to the reader |
| `token_count` | Approximate budget accounting |
| `start_line`, `end_line` | Exact manuscript lines for “Open in chapter” |
| `entities` | Entity ids mentioned in the chunk |
| `pov_entity_id`, `location_entity_id` | Scene/chapter context, copied at index time |
| `content_hash` | Lets a reindex reuse an unchanged chunk's vector |
| `embedding` | 768-dimensional vector |
| `embedding_model` | Model that produced the vector |
| `text_search` | Generated `tsvector` for full-text search |

Indexes that matter:

- `ix_story_chunks_story_chapter` for story/chapter filtering.
- `ix_story_chunks_text_search` (GIN) for lexical search.
- `ix_story_chunks_entities` (GIN) for entity-array overlap.
- `ix_story_chunks_embedding_hnsw` for cosine vector search.

The HNSW index is global across all stories. The query still filters by
`story_id`; iterative scanning lets a selective story or arc filter keep
filling the candidate list. Details and build costs are in
[scale-report.md](scale-report.md).

## 1. Chunking

`chunk_chapter` works in two stages.

**Detect scenes.** A scene boundary is a Markdown heading, a screenplay heading
(`INT.`, `EXT.`), a horizontal separator, or two consecutive blank lines. If a
chapter has none of those, paragraphs are grouped into scene-sized blocks. This
avoids treating every paragraph as its own scene.

**Fill chunks.** Within a scene, sentences are packed until the chunk reaches
about 1,200–2,400 characters (roughly 300–600 tokens). Chunks never cross a scene
boundary, so a short scene becomes a short chunk. The last sentences of one
chunk seed the next with about 12% overlap.

Line ranges are computed from the original text, not from normalized text, so a
citation always points at the lines the writer sees. The content hash is over the
chunk text; the indexer reuses the previous vector when the hash matches.

The old `split_into_scenes` helper is still covered by tests but is not used by
the current indexer. New retrieval uses `chunk_chapter`.

## 2. Indexing

Saving a chapter calls `enqueue_reindex`, which writes a durable job with a
2.5-second debounce and a dedupe key of `chapter:<id>`. A worker — not the API
request — performs the work.

A reindex:

1. Captures the chapter revision and sets `index_status = indexing`.
2. Chunks the current text.
3. Reuses vectors from old chunks whose `content_hash` still matches.
4. Embeds only the missing chunks.
5. Re-checks the revision under a row lock. If the chapter changed, the old
   result is discarded and the newer queued job wins.
6. Replaces the chapter's `story_chunks` rows, records mentions, and marks the
   chapter `indexed`.

If the embedding model changes, startup queues chapters whose
`indexed_embedding_model` differs. Until that reindex finishes, hybrid search
can see a mix of old and new vectors because it does not currently filter
`StoryChunk.embedding_model`. Continuity's legacy scene path does filter by
model. This is a real migration-window limitation; see [Known gaps](#known-gaps).

Crashes are repaired by `reconcile_indexing_state`, which resets chapters stuck
in `indexing` to `pending` and queues them again. The worker uses
`FOR UPDATE SKIP LOCKED`, so run exactly one worker for a single local model.

## 3. Query path

`search_chunks` is the single entry point:

1. Build a `SearchFilters` object: chapter range, entity, arc, chunk kind,
   optional POV.
2. Normalize the query and derive three query forms:
   - semantic: the raw question, embedded;
   - lexical: distinctive terms joined with **AND**;
   - names: exact/trigram entity and alias matches.
3. Run the three candidate queries concurrently where possible.
4. Fuse the ranked lists with weighted RRF.
5. Merge adjacent chunks from the same scene and cap results per chapter.
6. Return hits plus per-stage timings.

The public route exposes chapter range, entity, arc, chunk kind, and `limit`.
`pov_entity_id` is available to internal callers but not the search form.

### Why three lists

- **Vector** finds paraphrase and meaning: “the beacon went dark” can match “the
  lighthouse was cold.”
- **Lexical** protects exact names, invented terms, and phrases that embeddings
  blur.
- **Names** connects a query to the story bible even when the passage uses an
  alias or the entity is only attached through an array filter.

### Fusion

For each ranked list, a hit contributes

~~~text
weight / (RRF_K + rank)
~~~

with `RRF_K = 60` and weights `[8.0, 0.5, 0.2]` for vector, lexical, and
name. Vector dominates because it carries recall; lexical and name are
precision signals. Equal weights and a lexical-heavy variant ranked worse on the
labelled set. These constants are deliberately in one place in
`retrieval.py`.

After fusion:

- adjacent chunks from the same scene are merged so the reader does not see two
  overlapping halves of one passage;
- at most three results come from one chapter;
- the final list is capped at the requested `limit` (default 10, UI 20).

### Cache

An in-process TTL/LRU cache keyed by story, query, filters, limit, and a cheap
index version avoids repeating identical searches. It is cleared when chunks or
facts change, but can be up to about 60 seconds stale in the worst case. It is
not shared between processes; with multiple API processes each has its own.

## 4. Entity context and Ask

### Entity context

`build_entity_context` answers “what does the story already know about these
people?” before prose is added. It reads accepted facts and relationships for
the entities in the scene, orders them by relevance, and enforces a token
budget with `approximate_tokens`.

The point is continuity: a fact established fifty chapters ago should survive
even if the nearest prose passage is not the best match. Context is assembled
from the database, not by embedding the whole chapter.

**It is not wired into the answer path.** Today the helper is called by
`retrieve_for_scene` (tests only) and covered directly by tests. Hybrid search
does not call it, `Ask the story` does not call it, and the continuity judge still
uses the older `retrieve_evidence` path. Treat entity-first context as available
plumbing, not as behavior you can claim.

### Ask the story

`Ask the story` is deliberately simpler than search: it embeds the question,
takes the eight nearest vector chunks for that story, and asks the configured
model for JSON with an answer and citations. It does **not** use the weighted RRF
list, lexical/name retrieval, entity context, or a reranker.

A citation is kept only when its chunk id is in the eight, its quote appears
exactly in that chunk, and the quote is at least 15 characters long. The response
caps citations at six. If the model says it is unsure, or no supported citation
remains, the response refuses rather than inventing an answer.

This is a quality opportunity before it is a performance one: asking from the
hybrid list (or from entity context) would likely recover facts that the nearest
eight vectors miss. Measure it on a larger graded set before changing it.

## 5. Surfaces

| Surface | Path | Behavior |
|---|---|---|
| Find in story | `GET /stories/{story_id}/search` | Ranked passages, filters, scores, timings, entity ids |
| Ask the story | `POST /stories/{story_id}/ask` | Grounded answer or refusal, with validated citations |
| Continuity | worker + `/continuity` | Separate evidence path, model-filtered scene vectors |
| Evaluation | `python -m app.eval.run` | Recall, MRR, nDCG, continuity scoring |

The search response keeps its diagnostics visible in the UI: “How the query was
read” shows the semantic query, lexical terms, and entity count, while each hit
can expand its score breakdown. That is intentional — when a search misses, the
first question is which retrieval path failed.

## 6. Evaluation

The labelled set is 70 questions over the 12-chapter *Lantern Coast* evaluation
story in `backend/eval/datasets/stillroom.json`.

~~~bash
cd backend
uv run python -m app.eval.run --mode legacy
uv run python -m app.eval.run --mode hybrid
uv run python -m app.eval.run --mode legacy --out ../Docs/eval/baseline.json
uv run python -m app.eval.run --mode hybrid --out ../Docs/eval/hybrid.json
~~~

Latest committed results:

| Metric | Vector-only | Hybrid |
|---|---:|---:|
| recall@5 | 0.9857 | **1.0000** |
| recall@10 | 1.0000 | 1.0000 |
| MRR | 0.7667 | **0.7674** |
| nDCG@10 | 0.8254 | **0.8259** |
| p50 | 122.98 ms | 142.75 ms |
| p95 | 148.68 ms | 176.24 ms |

The hybrid gain is small because this set is small and easy for dense retrieval.
Do not use these numbers to claim the system is strong on a real novel. The
latency numbers include query embedding but run over a 12-chapter index, so they
measure the pipeline and Ollama, not scale.

Continuity has its own 30-case seeded set:

~~~bash
uv run python -m app.eval.run --mode hybrid --continuity \
  --continuity-judge ollama --continuity-limit 30
~~~

See [evaluation.md](evaluation.md) for what each report proves.

## 7. Performance

### Current measured shape

At 1,029,590 words / 1,100 chapters / 6,600 chunks on the development machine:

| Measurement | p50 | p95 | Notes |
|---|---:|---:|---|
| Hybrid search, idle | 135.5 ms | 191.2 ms | 30 unique queries, HNSW, warm Ollama |
| Hybrid search, 30-minute soak | — | 700.7 ms | Mixed load, worker reindexing |
| Query embedding | 69.6 ms | — | Largest single stage |
| Vector scan + chunk load | 20.2 ms | — | HNSW, versus 179.0 ms exact |
| Exact scan on same corpus | 365.3 ms | 635.2 ms | Historical comparison |

The first search after the embedding model is evicted takes about 4.7 seconds.
That is model loading, not query cost. The cache makes repeated identical
searches much cheaper, so benchmarks use unique queries and `use_cache=False`.

### The 10k question

With the old exact scan, the 10,000-chunk benchmark measured:

| Stage | p50 | p95 |
|---|---:|---:|
| Query embedding | 109 ms | 120 ms |
| Vector scan | 256 ms | 291 ms |
| Lexical | 2 ms | 4 ms |
| **End-to-end** | **381 ms** | **437 ms** |

HNSW removes most of the vector-scan cost. A clustered-vector benchmark measured
the vector stage at 3.0 / 4.2 ms p50/p95 at 10k, 3.4 / 5.4 ms at 50k, and 2.2 /
4.8 ms at 100k, with recall@30 of 1.0 at `ef_search=400`. That is strong
evidence the index is fast; it is **not** an end-to-end API measurement. Query
embedding, fusion, filtering, and the HTTP layer still need to be measured on a
real 10k-chunk story with the current code.

Reproduce the exact-scan baseline:

~~~bash
cd backend
uv run python -m app.eval.bench_retrieval --chunks 10000 --queries 1 --keep
uv run python -m app.eval.bench_retrieval --measure-only --keep \
  --chunks 10000 --queries 50 --out ../Docs/eval/latency-10k.json
~~~

Reproduce the HNSW microbenchmark:

~~~bash
uv run --project backend python scripts/bench_hnsw.py \
  --sizes 10000 50000 100000 --ef-search 200 400 800
~~~

The retrieval benchmark needs PostgreSQL and Ollama. The HNSW benchmark needs
only PostgreSQL; it builds a disposable `bench_chunks` table, not a story, and
must not point at production data.

## 8. Tuning safely

Change one thing, run the labelled set, and keep the previous JSON. The knobs,
in rough order of leverage:

| Knob | Current | Where | Effect |
|---|---:|---|---|
| Vector weight | 8.0 | `retrieval.py` | More semantic recall |
| Lexical weight | 0.5 | `retrieval.py` | Exact terms and names |
| Name weight | 0.2 | `retrieval.py` | Story-bible matches |
| `RRF_K` | 60 | `retrieval.py` | Smooths the top of each list |
| `VECTOR_LIMIT` | 30 | `retrieval.py` | Candidate pool |
| `LEXICAL_LIMIT` | 30 | `retrieval.py` | Candidate pool |
| `NAME_LIMIT` | 10 | `retrieval.py` | Alias/entity pool |
| Per-chapter cap | 3 | `retrieval.py` | Diversity vs. depth |
| `ef_search` | 400 | `vector_search` | Recall vs. scan cost |
| Chunk target | 300–600 tokens | `chunking.py` | Passage size |
| Overlap | 12% | `chunking.py` | Boundary recall |

Do not tune against the 12-chapter set alone. Its ceiling is already near 1.0;
a change that “wins” there may do nothing on a 100k-word novel. Add questions and
a second manuscript first.

### When to consider a reranker

A cross-encoder could improve ordering after fusion, but it was not adopted: on
this set it added latency without a measured gain. Revisit only after a larger
graded set exists and measure:

- recall@5 and nDCG@10 before and after;
- p50/p95 with reranking included;
- whether the reranker runs locally and how much memory it needs.

## 9. Known gaps

These are real and should stay visible:

1. **No real-manuscript quality claim.** The 70-question set is small and the
   1M-word fixture has synthetic vectors. A licensed manuscript graded by a
   writer is still needed.
2. **10k end-to-end p95 is unmeasured after HNSW.** The vector benchmark is not
   the API. Re-run it before calling the Phase 5 target met.
3. **Soak p95 is 700.7 ms.** The 30-minute mixed run is not a 24-hour soak, and
   its p95 is much worse than the idle number. Report both.
4. **Ask is vector-only.** It takes the nearest eight chunks and ignores the
   hybrid ranking and entity context. This is the clearest quality gap in the
   answer path.
5. **Model-mixing window.** Search does not filter `embedding_model`; after a
   model change, old and new vectors can coexist until reindexing finishes.
6. **Shared table.** A global HNSW index reads rows for every story before the
   filter. A per-story partition may be needed for many tenants.
7. **Epithets and pronouns.** Name retrieval only knows registered aliases.
   “The lighthouse keeper” is invisible unless it is an alias or appears in the
   text; pronouns do not attach entities to chunks.
8. **Single writer.** One local embedding model and one worker are the tested
   shape. Concurrent writers on one GPU are not benchmarked.
9. **Cache staleness.** Up to ~60 seconds after a fact edit, and per-process.
10. **No reranker.** Deliberate, pending better labels.
11. **Continuity prompt audit.** Scans do not persist a prompt version/hash.

## 10. The open work, in order

If you are picking this up, do these in order and write down the result:

- [ ] Build a licensed 20–50 chapter benchmark with at least 200 questions
      graded by a writer. Freeze the dataset and record the model versions.
- [ ] Measure the **API** at 10k chunks with HNSW: warm and cold, unique
      queries, cache disabled, p50/p95/max. Update the 300 ms target honestly.
- [ ] Repeat the 30-minute soak or run a longer one with a real provider. Keep
      idle and loaded p95 separate.
- [ ] Add a regression test or guard for mixed embedding models during a model
      switch.
- [ ] Evaluate `Ask` against the hybrid list plus entity context; today it is
      nearest-eight-vectors only.
- [ ] Evaluate pronoun/epithet linking and a reranker on the larger set.
- [ ] Decide whether tenant scale needs per-story partitions.

Until the first two are done, describe retrieval as “working and measured on a
small set,” not “production-tuned.”

## Related reading

- [retrieval.md](retrieval.md) — Phase 5 design notes and original benchmarks.
- [evaluation.md](evaluation.md) — report map and reproduction commands.
- [embedding-decision.md](embedding-decision.md) — Nomic vs. Qwen3 vs. BGE-M3.
- [scale-report.md](scale-report.md) — 1M-word fixture, HNSW, storage.
- [limitations.md](limitations.md) — product-level limits.
- [architecture.md](architecture.md) — where retrieval sits in the request path.
