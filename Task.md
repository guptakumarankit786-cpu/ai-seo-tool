# Tasks

_Last updated: 2026-12-07. Raw ideas live in [docs/ideas.md](docs/ideas.md); only move them here when the user decides to build them._

## ✅ Done
- [x] Repo setup: `main` (stable) + `test` (development), public repo hygiene, `.gitattributes` (LF)
- [x] Stack scaffold: FastAPI + Postgres + Alembic + Next.js 16 in Docker Compose
- [x] Google OAuth (Internal Workspace app), encrypted token storage, multi-account
- [x] Property discovery (all Search Console properties of an account)
- [x] Performance: manual 90-day sync, dashboard (KPIs vs previous period, chart, top queries/pages, 7/28/90d) — verified identical to Google
- [x] Indexing (inspected by app): sitemap + search URL discovery, URL Inspection within 2,000/day quota, reasons with page lists
- [x] Indexing (Search Console export upload): overview + per-reason URL lists, wrong-site protection
- [x] Worth fixing vs. safe to ignore: verdict + action per reason, sitemap-cleanup flags
- [x] Integrations: Performance + Indexing links for every client
- [x] Performance: brand vs non-brand queries — editable brand terms, segment cards, daily chart, Top queries filter, hidden-clicks note
- [x] 16 months of data: 3 / 6 / 16-month sync in monthly chunks with progress, "Latest days" sync, 3m–16m ranges, compare with previous period or last year (dashed on chart), generated `query_norm` for fast keyword matching — verified identical to Google
- [x] Keywords tab (part 1): High performance, Questions, Buying intent, Long-tail, New, Lost, Rising, Declining, Low CTR, Zero clicks — combinable chips with counts, All/Brand/Non-brand, search, sort, paging; cached tagged sets, 28-day set pre-built after sync
- [x] Keywords tab (part 2): Striking distance (main page 4–20, potential clicks at position 3) and Cannibalisation (2+ pages ≥ 10%, sitelinks flagged) from live query+page data, cached until next sync / 24 h
- [x] Keywords tab (part 3): Competitors chip with editable competitor terms; Seasonal (peak repeats in both years, status in / coming up / off season) and Spikes (one-off surges) from a monthly cache rebuilt after sync
- [x] Low CTR pages: Top pages All / Low CTR switch, page flagged when CTR < half the site's typical page CTR at its position (ideas #5p)
- [x] Export upload tested on a real Search Console export: fixed header-row bug (every real upload was rejected), site check from URLs / file name, British-spelling reasons
- [x] Fix: Keywords tab empty after an unclean shutdown (UNLOGGED cache rows lost) — empty cache entries are rebuilt; Next.js 16.4.0 → 16.4.3 (critical security advisories)
- [x] Integrations redesign: clients grouped by brand, search-data status (up to date / behind / no data / failed / syncing) with range, indexing data (pages inspected, export), manual Sync, status filter chips, search
- [x] Pages tab part 1: page-type cards (Home / Collections / Products / Blogs / Pages / Other / Shopping listings) + filter chips (High performance, Low CTR, Striking distance, Rising, Declining, New, Lost, Zero clicks); Top pages reuses the same page rows
- [x] Pages tab part 2: page detail — KPIs vs comparison, daily chart, keywords bringing the page traffic, indexing status + export lists; opened from the Pages tab and Top pages
- [x] Fix: two requests opening the same range no longer both pull from Google / build the keyword set (advisory lock per property)
- [x] Pages tab part 3: content decay — last 3 full months vs the 3 before (≥ 30% drop, 30+ clicks, falling 2 of 3 months) with likely cause (sudden drop / ranking / fewer searches / lower CTR) and advice
- [x] Client pages: Period → Data → Explore toolbar (sync on every tab, hint when the period needs older data); Change column on Top queries / Top pages
- [x] One date bar for every report: presets or custom dates; compare previous / last year / custom dates / none; shared by all tabs and clients, remembered in the browser
- [x] Content decay: "Sync full 16 months" button inside the not-enough-history message
- [x] Nightly "Latest days" sync at 02:00 for clients with data, missed nights caught up (ideas #3)
- [x] GA4 step 1: read-only Analytics access at sign-in, "GA4 access granted" per account
- [x] GA4 link per client (ideas #14a): GA4 properties listed with their website, auto-matched by website (most 28-day sessions when several), editable select per client
- [x] GA4 matching falls back to GA4 properties named after the site's domain or brand (GA4 naming differs from Search Console)
- [x] GA4 revenue per page (ideas #14b): Google organic sessions, key events, orders, revenue on the Pages tab (sortable) and page detail; GA4 totals, unmatched-landing warning, "revenue not tracked"
- [x] GA4 tab (ideas #14c): all channels — KPIs with change, sessions per day, channels, devices, top landing pages, Unassigned warning
- [x] AI traffic tab (ideas #14d): AI Assistant channel + known assistant sources, by assistant, daily, landing pages, share of sessions; ChatGPT ads apart
- [x] Shopify pixel-sandbox landing pages folded into the real page (GA4 pages, Pages tab)
- [x] Fix: a long sync failed with 401 when its token expired mid-month — fresh token per download, renewed 10 min before expiry
- [x] Fix: backend stayed down after its file watcher crashed (nightly syncs stopped) — containers restart automatically
- [x] Google updates tab: Google's core / spam updates from the Search Status Dashboard, site change before → after, pages hurt and gained (28 or 14 days, adjusted for the site-wide change); per page the cause (judged from its keywords), what to do, a fix checklist and the keywords it lost; fewer-searches pages listed apart as "Not the update"; Markdown report download to share or hand to Claude
- [x] GA4 tab organic only: Organic Search + Shopping + Video, not Organic Social or paid
- [x] Reports step 1: monthly report across all clients (Search Console + GA4 organic, vs last month / last year), Download PDF
- [x] Reports step 2: client report per month (Search Console vs last month / last year, chart, brand split, top keywords / pages, GA4 organic), A4 portrait PDF
- [x] Brand terms: default learned from search data (short name, main domain not subdomain), suggested brand terms in the editor (misspellings, sub-brands / product words)
- [x] Backend test suite (326 tests)
- [x] Project docs: PRD, Architecture, Rules, Design, Task, Memory
- [x] First stable release **v0.1.0** (2026-10-26): `main` fast-forwarded to `test`, tagged; clean Docker rebuild + 194 tests + smoke test passed
- [x] Release **v0.1.1** (2026-10-26): empty-Keywords-cache fix + Next.js 16.4.3 security upgrade
- [x] Release **v0.1.2** (2026-10-27): Integrations redesigned as a clients list grouped by brand
- [x] Release **v0.2.0** (2026-12-07): Pages tab, one date bar, nightly sync, GA4 link / revenue per page / GA4 tab, AI traffic, Google updates, monthly reports with PDF — 314 tests + smoke test passed

## 🔜 Next — GSC phase (approved 2026-10-15, see docs/ideas.md)
- [ ] Pick the next feature from the backlog / ideas

## 📋 Backlog (approved ideas, not started) — in this order

## 🛠 Tech debt
- [ ] Move background jobs (sync, inspection) out of the API process into a worker — today a running job blocks backend auto-reload and dies on restart
- [ ] App login / access control before hosting anywhere non-local
- [ ] Frontend automated tests (Playwright) once screens settle
- [ ] Production config: `next build` / `next start`, non-reload uvicorn, HTTPS redirect URI
- [ ] Silence the starlette `anyio.abc.BlockingPortal` deprecation warning (upgrade FastAPI/Starlette)
