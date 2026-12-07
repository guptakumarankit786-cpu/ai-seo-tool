# Product Requirements — AI SEO Tool

_Last updated: 2026-12-07_

## 1. Vision

One workspace where an SEO agency team can see every client's search data in one place and get **clear, prioritised advice** on what to fix — instead of jumping between Search Console accounts and spreadsheets.

The tool connects to each data source once, keeps its own history, and turns raw reports into "here's what's worth your time".

## 2. Users

| User | Needs |
|---|---|
| **SEO specialist** (primary) | Check a client's traffic and indexing quickly, find problems, know which ones actually matter. |
| **SEO lead / agency owner** | See all clients at a glance, spot who needs attention, report progress. |

The agency manages many client sites (dozens of Search Console properties) from one Google Workspace account.

## 3. Principles

1. **Feature by feature.** Ship one small, working slice at a time; test it on real data before moving on.
2. **The user decides when heavy work runs.** Expensive actions (syncs, URL inspections) are triggered per client by the user — no automatic bulk jobs unless explicitly added later. Exception the user asked for: the **nightly "Latest days" sync** (§4.2).
3. **Advice over raw data.** Every report should answer "is this worth fixing?" — not just list numbers.
4. **Match Google's numbers.** Where we show Google data, it must equal what Google reports.
5. **Read-only towards clients.** The tool only reads from Google; it never changes anything in Search Console.

## 4. Features

### 4.1 Integrations — Google Search Console ✅
- Connect one or more Google accounts via OAuth (read-only Search Console scope).
- Auto-discover every Search Console property the account can see.
- Per client: **Performance** and **Indexing** pages.
- **Clients list** (Integrations page): one row per **brand** — properties of the same site (Domain, `https://www.`, `http://`) are grouped; the brand shows the property with the newest data. Each brand shows its **search data** status (Up to date / N days behind / No data yet / Sync failed / Syncing… plus the stored date range), its **indexing data** (pages inspected, latest export upload) and a manual **Sync** button. Filter chips with counts by status, search, and an expandable list of the brand's other properties, each with its own Sync.
- Disconnect removes the account, its tokens and all synced data.
- **GA4 link per client:** the same Google sign-in also grants read-only Google Analytics access. Connecting or "Refresh client list" lists every GA4 property the account can read with its website, and links each client to the GA4 property with the same website (ignoring `www.` and http/https). When no GA4 website matches (GA4 often tracks another domain or has no website), a GA4 property whose name or account name contains the site's domain ("example.com - GA4") or brand ("Example Store") is used. When several match (old / new, Shopify / site) the one with the **most sessions in the last 28 days** wins, newest on a tie. Each client row has a GA4 select to pick another property, "No GA4 property", or go back to automatic; a hand-picked choice is never overwritten.

### 4.2 Performance ✅
- **Nightly sync:** every night at 02:00 local (configurable) each client that already has data gets a "Latest days" sync, one after another (~10–15 min for all), so data is ready in the morning. A night the computer was off or asleep is caught up within 10 minutes of it being back on; a failed client waits for the next night. First (16-month) syncs stay manual. Shown on the Integrations page.
- Manual sync per client, up to **16 months** of history (Google's maximum): choose *Latest days*, *3 months*, *6 months* or *Full 16 months*. Long syncs run month by month, newest first, with progress shown; *Latest days* only fetches days after what's stored.
- Dashboard: clicks, impressions, CTR, average position, daily chart, top queries, top pages; ranges 7d / 28d / 3m / 6m / 12m / 16m.
- **Period → Data → Explore** on every client page: a bar above the tabs with **1 Period** (below) and **2 Data from Google** (Sync range + Sync button + stored data range). If the period or its comparison reaches before the stored data, it says which sync fills it (or that Google's 16 months can't). A finished sync reloads every report. Then the tabs to explore.
- **Change columns everywhere:** Top queries and Top pages on Performance show clicks change vs the comparison, like the Keywords and Pages tabs; the column hides with no (fully stored) comparison.
- **One date bar for every report** (above the tabs on Performance, Keywords, Pages and page detail): presets 7d / 28d / 3m / 6m / 12m / 16m or **custom dates**, and **Compare: previous period / same period last year (same weekdays, 52 weeks earlier) / custom dates / no comparison**. The choice applies to every tab and **every client** while the browser tab is open; every new visit starts at **28 days vs previous period**. When the comparison window isn't stored, the header says so ("no comparison: Oct 30, 2025 – Apr 27 isn't stored yet"). The comparison is drawn dashed on charts and drives every change figure and Rising / Declining / Lost; with "No comparison" those are hidden ("Choose a comparison above to use this"). If stored history doesn't fully cover the comparison window, no change is shown ("Not enough history to compare") rather than a misleading one. Views with their own rules say so: Seasonal, Spikes and Content decay use all stored history; Striking distance, Cannibalisation and page keywords stay ≤ 3 months (live from Google).
- Google returns at most ~5,000 keywords per day; the cut-off long tail had zero clicks in testing, so traffic numbers are unaffected.
- Numbers verified identical to Google's API.
- **Brand vs non-brand queries:** per-client brand terms, editable. Until the user saves their own, the default is **learned from search data** after each sync: the short name people search for when the domain is longer ("acme" for theacme.com, "zorb" for zorbtravel.com — only when searches use it without the rest of the name), else the domain name without a leading "the"; the main domain is used, not a subdomain. The editor lists **suggested brand terms** from the last 90 days, click to add: misspellings (1 letter off, 2 for names of 8+ letters, none for names under 5), and the most-clicked first words of non-brand searches (sub-brands, product lines, the brand in another script — next to generic words, so the user decides); brand / non-brand cards with change vs previous period and click share; daily brand vs non-brand chart; Top queries filter (All / Brand / Non-brand). Clicks Google hides at keyword level (anonymised queries) are shown separately, not guessed.
- **Low CTR pages:** Top pages has an All / Low CTR switch. A page is low CTR when it ranks top 10 with enough impressions (100 per 28 days) and its CTR is under half of the site's own typical **page** CTR at that position (no brand split; Shopping `?` URLs excluded). The Low CTR list is sorted by click shortfall — usually a title / description to rewrite.

### 4.3 Keywords ✅
A **Keywords** tab per client lists every keyword Google reported for the chosen range (7d–16m), with All / Brand / Non-brand, search, sortable columns, change vs the comparison period, and **combinable filter chips with counts**:

| Filter | Rule |
|---|---|
| High performance | The keywords that together bring 80% of clicks |
| Questions | how/what/why/when/where/which/who…, starts with can/should/is/do…, "?", "ways to", "tips for", "guide to", "meaning of" |
| Buying intent | buy, price, cost, cheap, discount, offer, deal, coupon, sale, best, top, review, vs, compare, alternative, online, delivery, COD, near me, free shipping… |
| Long-tail | 4+ words |
| New | Impressions now, none in the 90 days before |
| Lost | Clicks in the comparison period, none now |
| Rising / Declining | Clicks changed by ≥ 3 and ≥ 20% vs the comparison period |
| Low CTR | Top-10 position, enough impressions (100 per 28 days), CTR under half of the site's own typical CTR at that position — brand and non-brand judged separately |
| Zero clicks | Enough impressions, no clicks |

Comparison-based filters are disabled when stored history doesn't cover the comparison window. The first time a range is opened the keyword set is built (seconds to ~45 s for 16 months on very large sites); after that every filter, sort, search and page is instant. The 28-day set is pre-built at the end of each sync.

**Striking distance & Cannibalisation** (Keywords tab → view switch; 7 days – 3 months):

| View | Rule |
|---|---|
| Striking distance | The keyword's main page (most impressions) ranks 4–20 with enough impressions. Shows that page, other ranking pages, and **potential extra clicks** at position 3 using the site's own CTR there (brand / non-brand). |
| Cannibalisation | 2+ of the site's pages each get ≥ 10% of a keyword's impressions; every competing page with share, impressions, clicks, position. 3+ pages all in the top 3 = **likely sitelinks** (navigational search) — flagged as usually fine and listed last. |

Keyword+page data is pulled **live from Google** (free) the first time a range is opened (~5–30 s on large sites) and kept until the next sync or for 24 hours. Shopping / free-listing URLs (`?variant=…&utm_…`) are excluded.

**Competitors, Seasonal & Spikes:**

| Feature | Rule |
|---|---|
| Competitors chip | Editable competitor names per client (Keywords tab); searches mentioning one are tagged. Empty until the user adds names. |
| Seasonal | Over all stored history (full months, keywords with 1,000+ impressions): a calendar month seen in **both years** where the keyword had ≥ 2× its median month, ≥ 100 impressions, and stood out ≥ 25% from the months either side — **every time**. Status: in season / coming up (next 2 months) / off season. With Google's 16 months only ~3 calendar months repeat; coverage grows as stored history grows. |
| Spikes | Not seasonal, and one month holds ≥ 60% of the keyword's impressions at ≥ 5× its other months' median — spam/bot searches, news moments, short-lived rankings. Spikes in the first/last month of history are labelled as possibly a lost ranking / still growing. |

### 4.3b Pages ✅
A **Pages** tab per client (7d–16m, compare with previous period or last year):

- **Page types** from the URL: Home, Collections, Products, Blogs, Pages, Other, Shopping listings (`?variant=` URLs). A card per type with clicks, change, CTR, position and page count; click a card to list only that type.
- **Filter chips** (combinable, counts within the chosen type), same thresholds as keywords:

| Filter | Rule |
|---|---|
| High performance | The pages that together bring 80% of clicks |
| Low CTR | Top-10 position, 100+ impressions per 28 days, CTR under half of the site's typical **page** CTR at that position |
| Striking distance | Average position 4–20 with 100+ impressions per 28 days (home page left out — it ranks for too many searches) |
| Rising / Declining | Clicks changed by ≥ 3 and ≥ 20% vs the comparison period |
| New | 100+ impressions per 28 days now, none in the 90 days before (real data: most "new" pages without a minimum had 1–5 impressions) |
| Lost | Clicks in the comparison period, none now |
| Zero clicks | 100+ impressions per 28 days, no clicks |

Shopping listing URLs are never new, lost, low CTR or striking distance (Google rotates their parameters). Live query, ~0.3 s up to 16 months on a large site.

**Page detail** (click a page in the Pages tab or in Top pages): clicks, impressions, CTR (with the site's typical CTR at that position) and position vs the comparison period; daily chart with the comparison dashed; the **keywords bringing the page traffic** (position, CTR, brand / non-brand, "+n other pages shown for this search") and how many clicks came from searches Google hides; **indexing status** (inspection result with verdict and what to do, last crawl, in sitemap, Google-chosen canonical if different) and any uploaded Search Console reason lists that include the page. Keywords come from the live keyword+page pull (up to 3 months, cached until the next sync / 24 h).

**GA4 revenue per page** (Pages tab and page detail, for clients with a linked GA4 property): **Google organic** sessions, key events, orders (purchases) and revenue for visits landing on each page over the same range — Google only (source = google), so they sit like-for-like next to Search Console clicks. Sortable, so Low CTR / striking-distance pages can be ranked by money. GA4 is joined by host + path (no `www.`, decoded, no trailing slash); Shopping `?` rows get no GA4 numbers. A line above the table shows the site's GA4 totals (GA4's own totals, which match GA4's reports), warns when 5%+ of sessions landed on something that isn't a real page (Shopify's pixel sandbox URLs — ~half the sessions on one store), and says **"revenue not tracked"** when GA4 counts orders but no order value. Read live from GA4 and kept for an hour. GA4 dates are in the GA4 property's time zone (Search Console uses Pacific time). No comparison for GA4 numbers yet.

**Content decay** (Pages tab → "Content decay"; uses all stored history, needs 6 full months): pages whose clicks in the last 3 full months are **≥ 30% below** the 3 months before, from **30+ clicks**, falling in **at least 2 of the last 3 months** (one fall that recovers isn't decay). Shopping `?` URLs excluded. Biggest click loss first, with a month-by-month clicks bar, a type filter, and the **likely cause** with what to do:

| Cause | Rule (checked in this order) | Advice |
|---|---|---|
| Sudden drop | A single month fell 70%+ | A cliff, not decay — check redirects, removal, de-indexing, stock |
| Ranking dropped | Average position ≥ 1 place worse | Refresh / strengthen the content |
| Fewer searches | Impressions down 30%+, position held | Demand fading or seasonal; widen the page |
| Lower CTR | Impressions and position held, CTR down 30%+ | Rewrite title / description; check search features |
| Mixed | Small slips in each | — |

On real data (large Shopify store, 15 months): 50 decaying pages, 30 of them blogs; most often ranking dropped. Seasonal pages can appear too — true seasonality needs more than a year of stored history.

### 4.3c GA4 and AI traffic tabs ✅
Two tabs per client after Indexing, read live from the client's linked GA4 property (cached 1 h) and driven by the same date bar. GA4 isn't limited to stored Search Console history, so the comparison is always there. Without a GA4 link they say so and point to Integrations.

- **GA4** — **organic only**: Organic Search, Organic Shopping and Organic Video (not Organic Social, not paid): sessions, users, engagement rate, key events, orders, revenue (GA4's own totals, with change); sessions per day (comparison dashed); organic channels (sessions, change, engagement, orders, revenue — each row equals GA4's figure for that channel; rows don't add up exactly to the total because GA4 estimates session counts); devices; top 100 organic landing pages. Warns when 20%+ of **all** sessions are "Unassigned" (a tracking setup problem — organic is then undercounted).
- **AI traffic** — visits from AI assistants: GA4's "AI Assistant" channel plus known assistant sources GA4 files elsewhere (chatgpt.com, gemini, perplexity, claude.ai, copilot, deepseek, grok, meta.ai, mistral…), named per assistant. KPIs: AI sessions, share of all sessions, orders, key events, revenue with change; AI sessions per day; by assistant; the pages AI visitors land on (main assistant, sessions now / before, orders, revenue). **ChatGPT ads** (`cgpt_…` sources, paid) are listed apart and left out of the totals.
- Shopify's custom-pixel sandbox URLs (`/web-pixels@…/sandbox/modern/<path>`) are folded into the real page everywhere GA4 pages are shown (also the Pages tab).

### 4.3d Google updates ✅
A **Google updates** tab per client lists Google's **core and spam** ranking updates (from Google's official Search Status Dashboard feed, read at most every 6 hours and stored, so older updates stay after they leave the feed) with what each update was (Google's announcement and dates) and this site's clicks and position before → after. Pick an update to see **which pages it hurt, why, and what to fix**, the pages that only lost searches, and the pages that gained.

| Rule | |
|---|---|
| Windows | **28 or 14 days** (switch) before the rollout started vs after it finished — or the days so far while it's still rolling out (scaled to the window); needs 7 days of stored data after, and the before window stored |
| Lost clicks | Clicks 20%+ below what the **site-wide change** predicts (so site-wide swings aren't blamed on the update), from 10+ clicks before |
| Cause | **Gone from search** (no impressions after) · **Ranking dropped** · **Fewer clicks (CTR)** · **Fewer searches**. Judged from the page's keywords (clicks lost to ranking + gone vs CTR vs fewer searches; ranking wins a tie), because a page's average position moves when its search mix changes; page totals are the fallback |
| Pages hurt | Cause ranking / gone / CTR — each with a one-line explanation, **what to do**, a **fix checklist** for ranking drops (by page type: blogs / products / collections / site; spam-policy checklist for spam updates), the URL inspection for pages gone from search, and **the keywords it lost** (before → after clicks and position, cause per keyword) |
| Not the update | Cause fewer searches (position held) — listed apart: nothing to fix on the page |
| Gained | 10+ clicks after, 20%+ above expected, position 0.5+ better |

Shopping `?` URLs are left out. Updates rolling out in the same weeks are named (their effects mix). Uses each update's own dates, not the date bar. Discover updates and outages are left out (not in Search Console web data). Keywords come from the live keyword+page pull for both windows (first open of an update ~30 s on a large site, then cached until the next sync / 24 h); searches Google hides aren't in it.

**Download report:** one Markdown file per update (and window) with the update, the compared windows, the site change, every hurt page with its cause, what to do, checklist and up to 10 lost keywords, plus the Not-the-update and gained tables — to share, or give to Claude to plan the fixes.

### 4.3e Reports ✅
A **Reports** page (sidebar) with a **monthly report across all clients**: the last full calendar month (pick any stored month) vs the month before and the same month last year. One row per brand with stored data (the property with the most clicks that month): Search Console clicks with change vs last month and last year, CTR, position; **GA4 organic** (search, Shopping, video — not social) sessions with change, orders, revenue with change, in each GA4 property's own currency ("Not tracked" when GA4 counts orders but no value). Cards: clients, clicks across all clients (vs last month, clients with both months stored), growing / declining clients (clicks ±5% vs last month). A change shows only when that whole month is stored; a partly stored month is flagged "data to …". **Download PDF** prints the page (A4 landscape, light colours, no sidebar or buttons). GA4 is read live (one call per client, 8 at a time, cached 1 h).

**Client report** (click a client in the monthly report, or `/reports/<id>`): the same month for one client, made to send to the client. Search Console clicks, impressions, CTR and position, each vs last month **and** vs the same month last year; clicks and impressions per day (last month dashed); brand vs non-brand clicks with change and share; top 10 keywords and top 10 pages with change vs last month and position; GA4 organic sessions, users, orders and revenue (vs last month and last year) and the top 10 organic landing pages. Month select; **Download PDF** prints it on A4 portrait (~3 pages). GA4 uses the client property's own GA4 link.

### 4.4 Indexing — "Why pages aren't indexed" ✅
Google offers **no API** for the Page Indexing report, so there are two sources:

**a) Inspected by app**
- User clicks **Inspect pages** for a client.
- The app finds URLs from submitted sitemaps + clean pages seen in search data, and checks each with Google's URL Inspection API.
- Respects Google's quota (2,000 inspections / property / day); continues on later runs; re-checks results older than 7 days.
- Shows indexed / not indexed / waiting, and the list of reasons with affected pages.

**b) Search Console export**
- User uploads the Page indexing export (ZIP/CSV) from Search Console.
- Shows Search Console's exact reasons, page counts, source and validation status.
- Uploading a single reason's export adds its example URLs.
- Exports from a different site are rejected. Google's export doesn't name the site, so it's read from the exported URLs or Google's file name (`example.com-Coverage-…zip`); a renamed overview file can't be checked.
- Tested on a real export (2026-10-26): reasons, page counts, indexed / not-indexed totals and the 404 URL list match Search Console exactly.

**c) Worth fixing vs. safe to ignore**
- Every reason gets a verdict — **Worth fixing / Check pages / Safe to ignore** — with a one-line explanation and a concrete action.
- Flags sitemap URLs that shouldn't be in the sitemap (redirects, noindex, 404, etc.).

### 4.5 Planned
See [Task.md](Task.md) for the ordered backlog and [docs/ideas.md](docs/ideas.md) for raw ideas.
Highlights: keyword views (new, striking distance, long-tail, questions, buying intent…), automatic scheduled syncs, more data sources.

## 5. Non-goals (for now)
- Writing to Search Console (submitting sitemaps, requesting indexing).
- Multi-tenant SaaS / customer logins — this is an internal agency tool.
- Bulk "inspect all clients" jobs.

## 6. Constraints
- **Google limits:** Search Console keeps 16 months of performance data; data lags ~2–3 days; URL Inspection is 2,000/day/property and ~5–10 s per call.
- **OAuth app is Internal** to the agency's Google Workspace: only workspace accounts can connect (no weekly re-consent). Switching to External is needed to connect outside accounts.
- **Public repository:** no secrets, client names or client data in the repo.

## 7. Success measures
- Time to answer "what's wrong with client X's indexing?" drops from tens of minutes to under a minute.
- Every number shown matches Google for the same date range.
- Recommendations lead to fixes: tracked later via re-inspection / export comparisons.
