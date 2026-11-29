# Production-readiness audit

Date: 2026-11-29 · branch `hardening/phase-0` · scope: the Stillroom web
application, its API, and its documented deployment. This is an application
audit, not a certification. It records what exists, what was added in this
pass, and what is deliberately left to the operator or to a future release.

## Verdict

Stillroom is production-ready for a **single-owner installation** behind TLS,
whether it runs on a laptop or a small server. “Local” describes where it is
hosted, not who may use it: customers can reach a locally hosted copy, so an
unreachable API is treated as a product surface, not a developer inconvenience.
It is not a hardened multi-tenant SaaS. The largest remaining gaps are MFA,
administrator roles, a public legal contract, and a verified Docker/CI/staging
deployment; none of those can be honestly solved by adding a button.

Legend: **Present** already worked before this audit · **Added** implemented in
this pass · **Partial** exists with a documented limit · **N/A** wrong fit for
this product · **Gap** not implemented.

## 1. User experience and accessibility

| Item | Status | Where / why |
|---|---|---|
| Navigation and breadcrumbs | Present | Workspace rail, story rail, writing-desk breadcrumb, back links from wiki/settings. |
| Search, filtering, autosuggest | Present | Wiki search/filter panel, story search, command palette, inbox filters, saved views. |
| Responsive design | Present | Mobile header/nav, collapsible filters, stacked wiki rows, reflow checked at 375 px. |
| Loading states | Added | Layout skeletons replace spinner-only screens on the library, settings, writing desk, wiki hub, and AI-provider panel. Each is `aria-busy`, announces one hidden status, and stops shimmering under reduced motion. |
| Service outage handling | Added | Authenticated pages distinguish an unreachable API from empty data. The library, settings, writing desk, wiki hub, and diagnostics show a branded connection screen with retry; a chapter switch keeps the current chapter open and explains the failure; wiki inbox, threads, entity, and arc pages offer retry instead of a false “nothing here” state. |
| WCAG 2.1 AA keyboard/ARIA/contrast/alt | Partial | Landmarks, skip link, focus traps, `aria-live`, visible focus, reduced motion, 12 px floor. No independent audit; CodeMirror and drag gestures remain the hardest surfaces. |
| Custom 404 | Added | `frontend/app/not-found.tsx` returns a real HTTP 404. |
| Custom 500 | Added | `frontend/app/error.tsx` and `global-error.tsx`; no stack traces in the UI. |
| Custom 503 | Partial | API `/ready` returns 503 with a dependency report. Client-side outages show a branded connection screen, but a proxy-level maintenance HTML response remains an operator concern. |
| Client and server validation | Present | HTML constraints, form state, and Pydantic schemas; API errors keep a readable `detail`. |
| Spam protection | Added | Per-IP registration limit plus a hidden sign-up honeypot checked on both client and server. No CAPTCHA, so no third-party script or tracking. |
| Cookie consent | N/A | Only an HttpOnly session cookie, a CSRF cookie, and local preference/draft storage exist. There is nothing optional to consent to. |
| Privacy Policy | Added | Public `/privacy` page, linked from sign-in and Settings. |
| Terms of Service | Gap | The operator of a hosted copy must supply contract terms. The app now has a plain-language privacy note but no invented legal contract. |
| Accessibility Statement | Added | Public `/accessibility` page with target, built-in support, known limits, and feedback route. |

## 2. Authentication and authorization

| Item | Status | Where / why |
|---|---|---|
| Sign-up, sign-in, sign-out | Present | `/register`, `/token`, `/logout`; sign-up and sign-in share the auth screen. |
| Password reset | Present | One-time 30-minute token; SMTP when configured, console link for local installs. |
| Account deletion | Present | Typed username + password; removes active account data and sessions. |
| Secure sessions and timeouts | Present | HttpOnly, SameSite, Secure/`__Host-` in production, revocable `auth_sessions`, short configurable lifetime. |
| Multi-device sign-out | Present | Settings → Sessions lists devices and revokes one or all. |
| RBAC (Admin/Editor/User/Guest) | N/A | The product has one owner per story and no shared editing or admin console. Adding roles without a hosted multi-tenant model would be decorative. |
| MFA (TOTP/SMS/passkey) | Gap | Not implemented. Add before exposing a multi-user instance to the public internet; a local single-owner install relies on a strong password, TLS, and session revocation. |

## 3. Security

| Item | Status | Where / why |
|---|---|---|
| HTTPS/TLS and redirects | Partial | Caddy/Compose supports TLS and the app sets Secure cookies + HSTS in production. TLS termination and HTTP→HTTPS redirect remain deployment configuration. |
| SQL injection | Present | SQLAlchemy expression language/ORM; no string-built SQL from user input. |
| XSS | Present | React escaping by default; no user HTML rendering; production CSP now enforced. |
| CSRF | Present | Double-submit cookie + `X-CSRF-Token`, origin checks, SameSite cookies. |
| Rate limiting / DDoS | Partial | Login, registration, password reset, and AI scans are limited. Network-level DDoS protection belongs at the proxy/host. |
| CSP | Added | Production CSP is enforced (external scripts, objects, framing, and form posts blocked); report-only in development for HMR. |
| HSTS / X-Frame-Options / CORS | Present / Added | HSTS and CSP added to Next; frame denial, nosniff, referrer and permissions policies; backend CORS restricts configured origins. |
| Password hashing | Present | `pwdlib` recommended hash; plaintext never stored. |
| Encryption at rest | Partial | Per-user AI keys are Fernet-encrypted; the database itself relies on disk encryption. Backups are unencrypted by default. |

## 4. Performance

| Item | Status | Where / why |
|---|---|---|
| Browser/server/edge caching | Present / N/A | Next static output, TanStack Query, immutable build assets, API ETags. No CDN, because this is a private single-host app. |
| Image formats, lazy loading, minification | Present / N/A | Next optimizes and minifies; the product has no user image library, so AVIF/WebP conversion is not a feature. |
| Database indexes, pooling, query work | Present | HNSW/trigram/GIN indexes, partial unique indexes, pool (5 + 5 overflow), pre-ping, statement timeouts, slow-query logging, measured budgets in `Docs/perf.md`. |
| Load balancing / autoscaling | N/A | One app instance and one worker are the documented deployment for one GPU/host. |

## 5. SEO and metadata

| Item | Status | Where / why |
|---|---|---|
| Titles, meta, canonical, Open Graph, Twitter | Partial | Root metadata, per-page legal titles, favicon. Authenticated pages intentionally have no share cards or canonical URLs. |
| `robots.txt` / sitemap | Added / N/A | `robots.txt` disallows everything. A sitemap would advertise private routes; none exists. |
| Schema.org JSON-LD | N/A | No public content to mark up. |
| Clean URLs / 301 redirects | Present | Readable App Router paths; no public URL migration requiring redirects. |

## 6. Content and business

| Item | Status | Where / why |
|---|---|---|
| CMS / admin publishing | N/A | Stillroom is the writing and wiki product; there is no marketing CMS to administer. |
| Transactional email | Partial | Password-reset email only (SMTP or console). No welcome/receipt/alert email because there are no purchases, subscriptions, or alert preferences. |
| Webhooks, payments, CRM, support desk | N/A | No commerce or third-party customer workflow. |

## 7. Monitoring, operations and delivery

| Item | Status | Where / why |
|---|---|---|
| Privacy-compliant analytics | N/A | No analytics SDK, pixels, or telemetry. Local diagnostics and the AI usage ledger cover operational needs. |
| Centralized logs / error tracking | Partial | Structured request logs, request ids, slow-query logs, error bodies with ids. No Sentry/Datadog exporter; an operator can ship stdout. |
| `/health` and uptime checks | Present | `/health` does no I/O; `/ready` checks DB, pgvector, schema, Ollama, worker; `/system/diagnostics` for operators. |
| Encrypted automated backups + tested restore | Partial | `scripts/backup.sh`, retention, and `scripts/verify-backup.sh` restore drill are documented. Encryption/off-site rotation is operator work. |
| CI/CD, staging, zero-downtime | Partial | GitHub Actions runs lint/type/tests/build/audits; Compose exists but has not run here; no staging cluster or blue-green deploy. |

## What changed in this pass

- Custom 404, route-level 500, and root global-error surfaces, all keyboard reachable and free of internal error details.
- One `<main>` landmark per authenticated page, a first-tab **Skip to content** link, a distinct mobile navigation label, and focus transfer into the page.
- Enforced production CSP, HSTS, `X-Permitted-Cross-Domain-Policies`, and `Cross-Origin-Opener-Policy`; development keeps a report-only policy with HMR allowances.
- Private-app `robots.txt` and `noindex, nofollow` metadata, plus an app icon.
- Public `/privacy` and `/accessibility` pages, linked before sign-in and from Settings → Data & privacy.
- Sign-up honeypot on the client and server; the per-IP limit remains the real barrier.
- Customer-facing outage handling: API failures no longer render empty libraries, settings, or “nothing waiting” wiki screens. Network and 5xx messages are rewritten for readers, raw 5xx details are withheld, initial loads show a branded retry screen, and a failed chapter switch keeps the open chapter rather than throwing an unhandled Next.js error. Wiki inbox, threads, entity, and arc pages also expose retry. `frontend/scripts/outage-qa.mjs` (12 checks) aborts API requests in the browser to exercise the path without stopping the server.
- `frontend/scripts/readiness-qa.mjs` (26 checks) covers the 404, robots policy, headers, legal pages, mobile reflow, landmarks, skip link, proxy health, and console/CSP errors.

## Deliberately still open

1. **MFA** and a real **RBAC/admin** model before a public multi-tenant deployment.
2. **Terms of Service** and any jurisdiction-specific privacy addendum from the operator.
3. **TLS/HTTP redirect, DDoS protection, and maintenance 503** at the reverse proxy.
4. **Encrypted off-site backups** with a restore performed on the target hardware.
5. **Docker Compose and GitHub Actions exercised once** on a real host; see `Docs/deployment.md` and `AGENTS.md`.
6. **Independent WCAG audit** and screen-reader testing of CodeMirror selections, inline canon marks, and diff views.
7. **Sentry/Datadog-style error tracking** if the operator wants alerting beyond stdout.
