# Contributing

Thanks for taking a look. Stillroom is a self-hosted writing app; the most useful
contributions are focused fixes, tests that fail before the fix, and
documentation that keeps an honest record of what was measured.

## Before you start

Read [README.md](README.md) for the product and setup, then
[Docs/README.md](Docs/README.md) for the document map. If you are changing
retrieval, read [Docs/rag.md](Docs/rag.md) first; it explains the pipeline and the
measurements that must be updated with a change.

For environment-specific commands and known traps, see [AGENTS.md](AGENTS.md).
That file is written for this development machine; the README is the portable
version.

## Development loop

~~~bash
make install                 # uv sync + npm ci
make dev-backend             # API on :8000
make worker                  # second terminal; indexing/AI jobs
make dev-frontend            # third terminal; UI on :3000
~~~

One task per change. Keep the diff scoped; do not rename API paths or change
response shapes during an unrelated cleanup. If a change needs a migration, add
a new one instead of editing an applied migration.

## Code style

- Python: Ruff, line length 120, Python 3.12. Run `uv run ruff check .` and
  `uv run pyright`.
- TypeScript/React: the repository uses tabs and the existing App Router
  conventions. Run `npm run lint` and `npx tsc --noEmit`.
- There is no repository-wide JavaScript formatter configured yet. Match the
  surrounding file; do not reformat an entire file just to change one line.
- Markdown: use relative links, keep code fences language-tagged, and do not
  present a target as a measurement. State the corpus, hardware, model, and
  whether a latency is idle or under load.
- `.editorconfig` sets the mechanical defaults. Do not add generated output,
  logs, dumps, or local environment files.

When a formatting-only change is useful, keep it in its own commit and say so.
A review should not have to find the behavioral change inside a whitespace diff.

## Tests

| Change | Minimum check |
|---|---|
| Python service or route | `uv run pytest -q` (or the focused test file) |
| TypeScript component | `npm test`, `npm run lint`, `npx tsc --noEmit` |
| Page or navigation | `npm run build` and the relevant Playwright suite |
| Retrieval or ranking | `tests/test_retrieval.py`, `tests/test_search_api.py`, and an eval run |
| Migration | `uv run alembic upgrade head` on a disposable database |
| Docs | `uv run --project backend python scripts/check_doc_links.py` |

Browser suites run against a production build, not `next dev`:

~~~bash
cd frontend
npm run build
npx next start
~~~

The API must be on port 8000. Most suites also need the worker and Ollama. Direct
API writes in a QA script must send the `csrf` cookie in `X-CSRF-Token`.
Registration is limited to 3 per hour and login to 5 per 15 minutes; restart the
API to clear the in-process buckets between retries.

## Database changes

- Add an Alembic migration; never edit one that has already run.
- Additive changes are preferred. If a column is retired, keep old backups
  restorable.
- New endpoints need a Pydantic response model and an ownership test.
- The test suite uses `stillroom_test` and stubs model calls. Never require a
  real provider key for tests.

## Documentation changes

Behavior changes belong in the source document, not only in a phase acceptance
page. The phase pages are a record of what was true then. If a measurement is
superseded, add the new result and a date rather than deleting the old one
silently.

The README and `Docs/README.md` are the front door. Keep them short enough to
scan and link to the detailed page.

## Reporting a problem

Include the page or endpoint, the expected result, the actual result, the request
id from the error body or logs, and whether the API, database, worker, or model
was unavailable. Do not paste manuscript text, API keys, cookies, or
`.env` contents into an issue.

For a security issue, do not open a public issue with exploit details. Use the
repository's private security advisory flow if it is enabled; otherwise contact
the maintainer directly.
