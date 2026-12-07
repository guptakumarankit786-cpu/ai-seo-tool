# Design — AI SEO Tool

_Last updated: 2026-12-07_

## 1. Principles
- **Calm, data-first.** Numbers and advice are the hero; chrome stays quiet.
- **Answer "what should I do?"** Verdicts and actions sit next to the data, not on a separate page.
- **Honest states.** Always show where data came from, when it was fetched, and what's still loading or missing.
- **Light and dark** follow the system setting.
- **Works on a phone** (single column, wrapping toolbars) but optimised for desktop.

## 2. Tokens (`frontend/src/app/globals.css`)

| Token | Light | Dark | Use |
|---|---|---|---|
| `background` | `#f7f7f8` | `#0e0e11` | page |
| `surface` | `#ffffff` | `#17171c` | cards, tables |
| `foreground` | `#16161a` | `#ececf1` | text |
| `muted` | `#6b6b76` | `#9a9aa6` | secondary text, labels |
| `border` | `#e4e4e9` | `#2a2a31` | dividers, outlines |
| `accent` / `accent-soft` | `#2563eb` / `#e8efff` | `#60a5fa` / `#1b2740` | primary actions, active states, links |
| `positive` | `#15803d` | `#4ade80` | good change, indexed, safe to ignore |
| `negative` | `#b91c1c` | `#f87171` | bad change, not indexed, worth fixing |
| `warning` | `#b45309` | `#fbbf24` | needs attention but not broken: data behind |
| `chart-clicks` / `chart-impressions` | blue / purple | lighter variants | chart lines |
| `chart-brand` / `chart-non-brand` | `#2563eb` / `#d97706` | `#60a5fa` / `#fbbf24` | brand (blue) vs non-brand (amber) everywhere: dots, share bars, chart lines |

Use tokens through Tailwind (`bg-surface`, `text-muted`, `border-border`, `bg-negative/15`) — never hard-coded colours.

**Type:** Geist Sans (UI), Geist Mono (code). Page title `text-2xl font-semibold`, section title `text-sm font-medium`, body `text-sm`, meta `text-xs text-muted`. Numbers use `tabular-nums`.

## 3. Layout
- Left sidebar (`md:w-56`) with app name + nav; becomes a top bar on mobile.
- Content max width: `max-w-6xl` (Integrations and client pages). Spacing `space-y-6` between sections.
- Client pages: back link → title + property badge → **Performance | Keywords | Pages | Indexing | GA4 | AI traffic | Google updates** tabs (scroll sideways on narrow screens) → content.

## 4. Components (`frontend/src/components/ui.tsx`)
| Component | Notes |
|---|---|
| `Card` | rounded-xl, border, surface background. |
| `Button` | `primary` (accent), `secondary` (outlined), `danger` (red text). Disabled = 50% opacity. |
| `Banner` | success / error message line. |
| `Badge` | small pill: property type, "sitemap". |
| `PropertyTabs` | underline tabs per client. |
| KPI card | label (xs muted) → big number → optional delta / hint. |
| Verdict badge | 🔴 **Worth fixing** (`negative/15`), 🔵 **Check pages** (`accent-soft`), 🟢 **Safe to ignore** (`positive/15`). |
| Expandable row | chevron + title + badges + count; opens advice box + URL table + "Show more". |
| Progress card | text + thin accent bar, polled every 2–3 s. |
| Segmented control | 7d / 28d / 3m / 6m / 12m / 16m ranges; "Inspected by app / Search Console export"; Top queries All / Brand / Non-brand; Top pages All / Low CTR. |
| Segment card | coloured dot + label, share-of-clicks bar, 4 metrics with change vs previous period. |
| Sync controls | select (Latest days / 3 / 6 / 16 months) + Sync button; status line underneath ("Data Jun 14, 2025 – Oct 12 · synced …", or "Syncing — month 4 of 17…"). |
| Client toolbar | Card above the tabs on Performance, Keywords, Pages, page detail: numbered steps **1 Period** (date bar) and **2 Data from Google** (sync select + button, status line, amber `warning` hint when the period needs older data than stored — "numbers below cover only …" when the period itself is partly stored, else "the comparison needs data from …"). Tabs below are step 3, explore. |
| Change column | Top queries / Top pages: "Change" (clicks vs comparison) after Clicks, green +n / red −n; column hidden when no row has comparison data. |
| Date bar | One per client page, inside the client toolbar (not on Indexing): segmented 7d / 28d / 3m / 6m / 12m / 16m / **Custom** (opens From–to date inputs + Apply) and a select "Compare: previous period / same period last year / custom dates / No comparison" (custom opens a second From–to row). Shared by every tab and client; header line reads "Sep 1 – Sep 30 · compared with Aug 1 – Aug 31", "… · no comparison", or "… · no comparison: Oct 30, 2025 – Apr 27 isn't stored yet". New visits start at 28d vs previous period. KPI deltas say "vs previous period" / "vs last year" / "vs comparison period"; chart shows the comparison dashed. Views that ignore the range say so in a muted line. |
| View switch | Pages: "All pages / Content decay" (decay hides the range controls). Keywords: "All keywords / Striking distance / Cannibalisation / Seasonal / Spikes" outlined buttons above the range controls (Seasonal/Spikes replace the range controls with "Uses all stored history"). |
| Striking row | keyword (brand dot) with its ranking page underneath (accent link, "+n other pages"); Potential in green "+n". |
| Cannibal item | keyword + "impr · clicks · n pages"; per page: share bar, %, impressions, clicks, position; green "Likely sitelinks — usually fine" pill. |
| Month bars | tiny bar per month (h-8); peak / spike months in accent, others muted; tooltip with month + impressions. |
| Season status pill | Coming up (red), In season (green), Off season (muted). |
| Filter chips | rounded pills "Label count"; active = accent border + soft fill; disabled (40% opacity, "—") when history is missing; selected chips' definitions listed underneath; "Clear". |
| Keyword row | brand / non-brand dot, keyword, small type tags underneath; Change coloured green/red; CTR shows "typical x%" under low-CTR rows; sortable headers with ↑/↓. |
| Low CTR pill | small red `negative/15` pill "Low CTR" next to a page in Top pages (All); CTR cell shows "typical x%" underneath. |
| Data status | dot + label: 🟢 Up to date (`positive`), 🟠 N days behind (`warning`), ○ No data yet (outlined, `muted`), 🔴 Sync failed (`negative`), pulsing 🔵 Syncing… (`accent`). Up to date = data within 1 day of the newest day Google has (today − 3). |
| Client row | brand (status dot, name links to Performance when data exists, property-type badge, "▸ n more properties") · Search data (status + date range / sync progress / error) · Indexing data ("n pages inspected · Export Oct 26" linking to Indexing, or "None yet") · Sync (range select + Sync + Open). Under the badges, when any account has GA4 access: "GA4 [select]" — first option "Name (auto)" / "No match found (auto)" (or "Match automatically" once picked by hand), then "No GA4 property", then GA4 properties grouped by account ("Name · website"); the choice applies to every property of the brand. Four aligned columns whenever the list itself is ≥ 56rem wide (container query, so ~1100px+ windows with the sidebar), stacked with inline labels below. Expanded properties show their full address (http:// vs https://) with their own Sync, Performance and Indexing links. |
| Nightly note | Integrations, under the clients count: "Clients with data sync every night at 2:00 AM while this computer is on; a missed night catches up when it's back." (`text-xs text-muted`). |
| Status filter chips | "All 33 · Up to date 1 · Behind 6 · No data 26"; chips with 0 are hidden (except All); `role=tablist`. |
| Page-type card | button card: type label + page count, big clicks, change vs comparison (green/red, %), "CTR x% · pos y"; selected = accent border + soft fill; click again to show all types. Grid 2 cols, 4 from `md`. |
| Page detail | back link → path as title, type + filter tags, "Open live page ↗" → range controls → 4 KPI cards (CTR card shows "typical x%") → chart → keywords table (brand dot, "+n other pages shown for this search", sortable) beside an Indexing card (Indexed / Not indexed pill, verdict badge, what to do, last crawled, in sitemap, canonical warning in `warning`, export lists). |
| Decay item | path (→ page detail, ↗ live) with type tag + cause pill (Ranking dropped / Sudden drop `negative`, Fewer searches `accent`, Lower CTR `warning`, Mixed outlined) and a one-line explanation with numbers and what to do · clicks month bars (last 3 months in accent) · "1,163 → 281 −76%" with "clicks per 3 months · −294/month". Month ranges in prose use "Jul 2026", not "Jul 26". |
| GA4 line (Pages table) | Above the pages table: "**GA4 · name** — Google organic: n sessions · n orders · n key events · ₹x revenue." (or "revenue not tracked (orders have no value in GA4)"); amber `warning` sentence when 5%+ of sessions have a landing page that isn't a real page. Without a link: "No GA4 property linked… Pick one on Integrations"; GA4 errors in `negative`. Columns Sessions, Key ev. (xl+), Orders, Revenue (lg+, sortable) after Pos.; "—" for Shopping rows and untracked revenue. |
| GA4 tab | "GA4 · name" muted line; period line ends "organic search, Shopping listings and video (not social), from GA4"; amber `warning` box when 20%+ of all sessions are Unassigned ("organic numbers below are undercounted"); 6 MetricCards (Sessions, Users, Engagement rate, Key events, Orders, Revenue / "Not tracked") in a 2 / 3 / 6-column grid; Sessions per day (SessionsChart, comparison dashed); Organic channels table beside a Devices card (share bar per device, orders · revenue); Top organic landing pages table (↗ live page). |
| AI traffic tab | Muted definition line; 5 MetricCards (AI sessions, Share of all sessions "of n sessions", Orders, Key events, Revenue); AI sessions per day; "By assistant" table (Change green/red, "new"); ChatGPT ads row muted with "paid · not in the totals above"; "Pages AI visitors land on" (Mostly from, Sessions, Before, Orders, Revenue). |
| Google updates tab | Segmented "28 / 14 days before vs after" + muted "Uses each update's own dates"; update list (name, Core `accent-soft` / Spam `warning/15` pill, rollout dates or "Rolling out since …", site clicks before → after with green/red %, pos before → after; not-ready rows muted and disabled: "Too early — needs data up to …" / "Before the stored data…"), selected row `accent-soft`; then a card with Google's announcement (↗) and an outlined "Download report ↓" link (Markdown file), the compared windows, site change, overlap warning in `warning` and the rule; then three lists — "Pages hurt — what to fix", "Not the update — fewer searches", "Pages that gained" (page → page detail, ↗ live, type tag, cause pill: Ranking dropped / Gone `negative`, Fewer clicks `warning`, Fewer searches outlined; Before, After with %, vs expected green/red, Position before → after). A "What to do" button expands a row: summary, **What to do**, checklist, inspection line for gone pages, "Clicks lost to: ranking n · gone n · CTR n · fewer searches n", and the keyword table (before → after clicks and position, cause tag). |
| MetricCard | Like the KPI card, for GA4 numbers: label, value, "+x% vs previous period" (green/red), optional muted hint. |
| Page GA4 card | Page detail, under the KPI cards: "GA4 · Google organic visits landing here · name" with Sessions, Orders, Key events, Revenue (or "Not tracked"). |
| Page row | path (links to page detail; ↗ opens the live page), type tag (outlined) + filter tags (accent-soft); CTR shows "typical x%" under Low CTR rows. |
| Reports page | Sidebar "Reports". Title "Monthly report · November 2026", muted line naming the compared months; month select + primary "Download PDF" (hidden in print). 4 cards: Clients, Clicks all clients (+x% vs Oct 2026), Growing (`positive`), Declining (`negative`). Table with two header groups "Search Console" (Clicks, vs last month, vs last year, CTR, Pos.) and "GA4 organic" (Sessions, vs last month, Orders, Revenue, vs last month), changes green / red, "—" when not stored; client links to Performance; amber "data to Nov 20" pill for partly stored months; "No GA4 property linked" / GA4 error across the GA4 cells. Print: A4 landscape, light palette, 10px table, rows don't split. |
| Client report | "← All clients" (hidden in print), title "example.com · SEO report November 2026", muted line naming the compared months; month select + "Download PDF". Sections: Google Search (4 cards — value, "+x% vs Oct 2026", "+y% vs Nov 2025"; position green when lower) + daily chart (last month dashed); Brand / Non-brand cards (clicks, change, share); Top keywords and Top pages tables (Clicks, vs last month, Pos.); GA4 organic (Sessions, Users, Orders, Revenue cards, "Not tracked" when orders have no value) + Top organic landing pages; muted footnote on sources. Print: A4 portrait, cards 4 across, tables stacked. |
| Terms editor | chips + Edit → comma-separated input, Save / Cancel / Reset to suggestion. Brand terms also show suggestion chips under the input ("+ acmo 50" — click adds to the input): short name and misspellings `accent-soft` with an accent border, top first words outlined and muted; tooltip says why and gives an example search. |

## 5. Patterns
- **Tables:** `table-fixed` with narrow fixed-width number columns so the text column gets the space; sticky header, truncated URLs with full URL on hover, host stripped (`/products/x`), numbers right-aligned, extra columns hidden on small screens.
- **Advice box:** muted summary line, then **What to do:** action; red sitemap-cleanup note when relevant.
- **Empty states** say what to do next ("Run an inspection…", "Upload an export…").
- **Errors** show the backend's message in plain words.
- **Long jobs** show live progress and quota remaining; never block the page.
- **Dates** show the year only when it isn't the current year ("Oct 12" vs "Jun 14, 2025"); long chart ranges label months ("Jun 25").

## 6. Copy
- Plain English, short sentences, no jargon where a simple word works ("Pages found", "Waiting to be inspected").
- Use Google's exact reason names so they match Search Console.
- Buttons are verbs: "Sync 90 days", "Inspect pages", "Upload export".

## 7. Accessibility
- Semantic buttons/links, `aria-expanded` on expandable rows, `aria-current` on tabs, `role="tablist"` on segmented controls.
- Colour is never the only signal — verdicts always have text labels.
