"""Google Search ranking updates and which of a site's pages lost (or gained) after each one.

Updates come from Google's Search Status Dashboard feed (free, official). For each update a page's
clicks per day in the window before the rollout started are compared with the window after it finished
(or the days so far while it's still rolling out), adjusted by the whole site's change so a seasonal or
site-wide swing isn't blamed on the update.
"""
import logging
from datetime import UTC, date, datetime, timedelta

import httpx
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.gsc.pages import page_type
from app.models import GoogleUpdate

log = logging.getLogger(__name__)

FEED_URL = "https://status.search.google.com/incidents.json"
DASHBOARD = "https://status.search.google.com/"
REFRESH_EVERY = timedelta(hours=6)
WINDOWS = (14, 28)
MIN_AFTER_DAYS = 7  # fewer days after the rollout than this is too early to judge
MIN_CLICKS = 10  # clicks in the window before (or after, for gains) for a page to count
CLICK_CHANGE = 0.2  # clicks 20%+ below (or above) what the site-wide change predicts
POSITION_CHANGE = 0.5  # and average position at least half a place worse (or better)

_last_refresh: datetime | None = None


def kind(name: str) -> str | None:
    """core / spam for the updates that move web rankings; None for Discover updates, outages and the rest."""
    lower = name.lower()
    if "core update" in lower:
        return "core"
    if "spam update" in lower:
        return "spam"
    return None


def fetch_feed() -> list[dict]:
    resp = httpx.get(FEED_URL, timeout=20)
    resp.raise_for_status()
    return resp.json()


def parse(incidents: list[dict]) -> list[dict]:
    out = []
    for x in incidents:
        name = x.get("external_desc") or ""
        k = kind(name)
        if x.get("service_name") != "Ranking" or not k:
            continue
        first = min(x.get("updates") or [{}], key=lambda u: u.get("when") or "")  # the announcement
        out.append(
            {
                "id": x["id"],
                "name": name,
                "kind": k,
                "begin": datetime.fromisoformat(x["begin"]),
                "end": datetime.fromisoformat(x["end"]) if x.get("end") else None,
                "url": DASHBOARD + x.get("uri", ""),
                "note": first.get("text"),
            }
        )
    return out


def refresh(db: Session, force: bool = False) -> str | None:
    """Store the feed's core / spam updates (at most every 6 hours); returns an error message if it can't be read."""
    global _last_refresh
    now = datetime.now(UTC)
    if not force and _last_refresh and now - _last_refresh < REFRESH_EVERY:
        return None
    try:
        items = parse(fetch_feed())
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        log.warning("Google updates feed: %s", exc)
        return "Couldn't read Google's update list just now; showing the updates stored earlier."
    for item in items:
        db.merge(GoogleUpdate(**item))
    db.commit()
    _last_refresh = now
    return None


def windows(update: GoogleUpdate, window: int, data_end: date | None) -> dict:
    """The before / after date windows for an update, the after window clipped to the stored data."""
    begin = update.begin.date()
    after_start = update.end.date() + timedelta(days=1) if update.end else begin  # so far, while rolling out
    after_end = after_start + timedelta(days=window - 1)
    if data_end and data_end < after_end:
        after_end = data_end
    return {
        "before_start": begin - timedelta(days=window),
        "before_end": begin - timedelta(days=1),
        "after_start": after_start,
        "after_end": after_end,
        "after_days": max((after_end - after_start).days + 1, 0),
        "ready_on": after_start + timedelta(days=MIN_AFTER_DAYS - 1),  # last stored day needed to judge
    }


def status(w: dict, data_start: date | None, data_end: date | None) -> str:
    if data_start is None or data_start > w["before_start"]:
        return "no_history"  # the window before the update isn't stored
    if w["after_days"] < MIN_AFTER_DAYS:
        return "too_early"
    return "ready"


def overlaps(update: GoogleUpdate, w: dict, others: list[GoogleUpdate]) -> list[str]:
    """Other updates rolling out during this one's before / after windows (their effects mix in)."""
    out = []
    for o in others:
        if o.id == update.id:
            continue
        o_end = (o.end or datetime.now(UTC)).date()
        if o.begin.date() <= w["after_end"] and o_end >= w["before_start"]:
            out.append(o.name)
    return out


def site_change(db: Session, property_id: int, w: dict) -> dict:
    """Whole-site clicks per window (after scaled to the window length) and average position."""
    b_clicks, b_impr, b_wpos, a_clicks, a_impr, a_wpos = db.execute(
        text(
            """
            select coalesce(sum(clicks) filter (where date <= :b1), 0), coalesce(sum(impressions) filter (where date <= :b1), 0),
                   sum(position * impressions) filter (where date <= :b1),
                   coalesce(sum(clicks) filter (where date >= :a0), 0), coalesce(sum(impressions) filter (where date >= :a0), 0),
                   sum(position * impressions) filter (where date >= :a0)
            from gsc_daily_metrics
            where property_id = :pid and date between :b0 and :a1 and (date <= :b1 or date >= :a0)
            """
        ),
        {"pid": property_id, "b0": w["before_start"], "b1": w["before_end"], "a0": w["after_start"], "a1": w["after_end"]},
    ).one()
    window = (w["before_end"] - w["before_start"]).days + 1
    scale = window / w["after_days"] if w["after_days"] else 0
    after = a_clicks * scale
    return {
        "before_clicks": int(b_clicks),
        "after_clicks": round(after),
        "change": (after - b_clicks) / b_clicks if b_clicks else None,
        "before_position": b_wpos / b_impr if b_impr and b_wpos is not None else None,
        "after_position": a_wpos / a_impr if a_impr and a_wpos is not None else None,
    }


def cause(b_clicks: float, b_impr: float, b_pos: float | None, after: float, a_impr: float, a_pos: float | None) -> str:
    """Why a page lost clicks: gone from search, lower rankings, fewer clicks at the same rank, or fewer searches.

    clicks = impressions × CTR, so with the position held the drop is split into fewer searches (demand, not the
    update) and fewer clicks per search (CTR).
    """
    if a_impr == 0:
        return "gone"
    if b_pos is not None and a_pos is not None and a_pos - b_pos >= POSITION_CHANGE:
        return "ranking"
    impr_ratio = a_impr / b_impr if b_impr else 1.0
    ctr_ratio = (after / a_impr) / (b_clicks / b_impr) if b_impr and b_clicks else 1.0
    return "demand" if impr_ratio <= ctr_ratio else "ctr"


def page_impact(db: Session, property_id: int, w: dict, site: dict) -> tuple[list[dict], list[dict], list[dict]]:
    """Pages hurt by the update, pages that lost clicks only because fewer people searched, and pages that
    gained — each beyond the site-wide change, biggest change first. Causes here come from page totals;
    `with_keyword_causes` replaces them with what the page's keywords show."""
    rows = db.execute(
        text(
            """
            select page,
                   sum(clicks) filter (where date <= :b1), sum(impressions) filter (where date <= :b1),
                   sum(position * impressions) filter (where date <= :b1),
                   sum(clicks) filter (where date >= :a0), sum(impressions) filter (where date >= :a0),
                   sum(position * impressions) filter (where date >= :a0)
            from gsc_page_metrics
            where property_id = :pid and date between :b0 and :a1 and (date <= :b1 or date >= :a0)
              and strpos(page, '?') = 0
            group by page
            """
        ),
        {"pid": property_id, "b0": w["before_start"], "b1": w["before_end"], "a0": w["after_start"], "a1": w["after_end"]},
    ).all()
    window = (w["before_end"] - w["before_start"]).days + 1
    scale = window / w["after_days"]
    # What the site-wide change alone predicts for every page.
    ratio = site["after_clicks"] / site["before_clicks"] if site["before_clicks"] else 1.0
    hurt, not_update, gained = [], [], []
    for page, b_clicks, b_impr, b_wpos, a_clicks, a_impr, a_wpos in rows:
        b_clicks, b_impr, a_impr = b_clicks or 0, b_impr or 0, a_impr or 0
        after = (a_clicks or 0) * scale
        expected = b_clicks * ratio
        b_pos = b_wpos / b_impr if b_impr else None
        a_pos = a_wpos / a_impr if a_impr else None
        a_impr_scaled = a_impr * scale
        row = {
            "page": page,
            "type": page_type(page),
            "before_clicks": int(b_clicks),
            "after_clicks": round(after),
            "expected_clicks": round(expected),
            "change": (after - b_clicks) / b_clicks if b_clicks else None,
            "vs_expected": round(after - expected),
            "before_impressions": int(b_impr),
            "after_impressions": round(a_impr_scaled),
            "before_position": b_pos,
            "after_position": a_pos,
        }
        if b_clicks >= MIN_CLICKS and after <= (1 - CLICK_CHANGE) * expected:
            row["cause"] = cause(b_clicks, b_impr, b_pos, after, a_impr_scaled, a_pos)
            row["lost_by"] = None
            (not_update if row["cause"] == "demand" else hurt).append(row)
        elif (
            after >= MIN_CLICKS
            and after >= (1 + CLICK_CHANGE) * expected
            and b_pos is not None
            and a_pos is not None
            and b_pos - a_pos >= POSITION_CHANGE
        ):
            gained.append({**row, "cause": "ranking", "lost_by": None})
    hurt.sort(key=lambda r: (r["vs_expected"], r["page"]))
    not_update.sort(key=lambda r: (r["vs_expected"], r["page"]))
    gained.sort(key=lambda r: (-r["vs_expected"], r["page"]))
    return hurt, not_update, gained


# ---------- what to do ----------

SUMMARY = {
    "ranking": "Ranks lower for its searches since the update.",
    "gone": "No longer shows in Google search.",
    "ctr": "Same position and about as many searches, but fewer people click.",
    "demand": "Fewer people searched for its keywords; its position held.",
}

ACTION = {
    ("ranking", "core"): "Google now prefers other pages for these searches. Search the keywords that lost, look at "
    "the pages now above you, and make this page the more helpful answer (checklist below).",
    ("ranking", "spam"): "Spam updates demote pages that break Google's spam policies. Check this page — and the "
    "links pointing to it — against the checklist and remove what breaks them; rankings come back on later crawls.",
    "gone": "Check the page still loads (no 404, redirect or noindex), is in the sitemap and is indexed — fix it and "
    "request indexing in Search Console. If it was removed on purpose, redirect it to the closest page.",
    "ctr": "The results around it changed (AI Overviews, ads, product listings) or its snippet looks weaker. Rewrite the "
    "title and meta description to match what people search, and add structured data (product, review, FAQ).",
    "demand": "Not caused by the update — fewer searches (seasonal, or less interest in the brand or product). "
    "Nothing to fix on the page; watch its keywords' search trend.",
}

CHECKLIST = {
    "blogs": [
        "Answer the main search in the first lines; cut filler and outdated parts",
        "Add first-hand experience: own photos, examples, results",
        "Show who wrote it and why they know (author bio, expert review)",
        "Update facts, dates and figures; cover what the top results cover and you don't",
        "Link to it from related products, collections and posts",
    ],
    "products": [
        "Write a unique description (not the maker's copy): benefits, how to use, who it's for",
        "Add real photos, video and customer reviews",
        "Show price, stock, delivery and returns clearly; keep Product structured data valid",
        "Answer common questions on the page (FAQ)",
        "Link to it from its collection and related blog posts",
    ],
    "collections": [
        "Add a short intro that matches the search (what's here, how to choose)",
        "Keep enough products in stock; put best sellers first",
        "Add useful filters and a short FAQ below the products",
        "Make the title and main heading match the main keyword",
        "Link to it from the menu, home page and related posts",
    ],
    "site": [
        "Make clear what the site sells and for whom, at the top of the page",
        "Show trust signals: reviews, contact details, about us, policies",
        "Check speed and mobile usability (Core Web Vitals in Search Console)",
        "Link to the main collections and best content",
    ],
    "spam": [
        "No keyword stuffing or hidden text",
        "No thin or mass-produced content (near-copies for many products, cities or keywords)",
        "No paid or swapped links pointing to it; disavow obvious spam links",
        "No third-party content hosted to borrow the site's ranking (site reputation abuse)",
        "No cloaking or sneaky redirects",
    ],
}


def advice(page_cause: str, update_kind: str, ptype: str) -> dict:
    """What happened to the page, what to do, and a checklist for its page type and the kind of update."""
    action = ACTION.get((page_cause, update_kind)) or ACTION.get(page_cause, "")
    checklist = []
    if page_cause == "ranking":  # the other causes have one clear action, no content checklist
        checklist = CHECKLIST["spam"] if update_kind == "spam" else CHECKLIST.get(ptype, CHECKLIST["site"])
    return {"summary": SUMMARY[page_cause], "action": action, "checklist": checklist}


# ---------- keywords behind a page's change ----------

KEYWORD_LIMIT = 50


def page_keywords(db: Session, before_entry: int, after_entry: int, pages: list[str]) -> dict[str, tuple[list, list]]:
    """The keyword rows of these pages in the before / after query+page pulls: {page: (before, after)}."""
    out: dict[str, tuple[list, list]] = {p: ([], []) for p in pages}
    if not pages:
        return out
    rows = db.execute(
        text(
            """
            select entry_id = :b, page, query, clicks, impressions, position
            from gsc_query_page_cache_rows
            where entry_id in (:b, :a) and page = any(:pages)
            """
        ),
        {"b": before_entry, "a": after_entry, "pages": pages},
    ).all()
    for is_before, page, query, clicks, impressions, position in rows:
        out[page][0 if is_before else 1].append(
            {"query": query, "clicks": clicks, "impressions": impressions, "position": position}
        )
    return out


def keyword_cause(lost_by: dict[str, int], fallback: str) -> str:
    """The reason most of a page's lost keyword clicks share (a keyword the page left counts as ranking)."""
    shares = {"ranking": lost_by["ranking"] + lost_by["gone"], "ctr": lost_by["ctr"], "demand": lost_by["demand"]}
    if not any(shares.values()):
        return fallback  # all its lost clicks were on searches Google hides
    return max(shares, key=lambda k: (shares[k], k == "ranking"))


def with_keyword_causes(
    hurt: list[dict], not_update: list[dict], keywords: dict[str, tuple[list, list]], window: int, after_days: int
) -> tuple[list[dict], list[dict]]:
    """Re-judge each losing page by its keywords — page-average position moves when a page starts showing for new
    searches, so it can blame rankings for a drop in searches (or the other way round)."""
    out_hurt, out_not = [], []
    for row in hurt + not_update:
        if row["cause"] != "gone":  # no impressions at all after: nothing to split
            _, lost_by = keyword_change(*keywords.get(row["page"], ([], [])), window, after_days)
            row["lost_by"] = lost_by
            row["cause"] = keyword_cause(lost_by, row["cause"])
        (out_not if row["cause"] == "demand" else out_hurt).append(row)
    out_hurt.sort(key=lambda r: (r["vs_expected"], r["page"]))
    out_not.sort(key=lambda r: (r["vs_expected"], r["page"]))
    return out_hurt, out_not


def keyword_change(
    before_rows: list[dict], after_rows: list[dict], window: int, after_days: int
) -> tuple[list[dict], dict[str, int]]:
    """Per keyword: clicks / impressions / position before vs after (after scaled to the window), tagged by why it
    changed; plus the clicks lost per reason. Biggest change first."""
    scale = window / after_days if after_days else 0
    before = {r["query"]: r for r in before_rows}
    after = {r["query"]: r for r in after_rows}
    out = []
    lost_by: dict[str, int] = {"ranking": 0, "gone": 0, "ctr": 0, "demand": 0}
    for q in before.keys() | after.keys():
        b, a = before.get(q), after.get(q)
        b_clicks, b_impr = (b["clicks"], b["impressions"]) if b else (0, 0)
        a_clicks, a_impr = (a["clicks"] * scale, a["impressions"] * scale) if a else (0, 0)
        b_pos, a_pos = (b["position"] if b else None), (a["position"] if a else None)
        change = a_clicks - b_clicks
        if not b:
            tag = "new"
        elif change >= 0:
            tag = "up" if change > 0 else "steady"
        else:
            tag = cause(b_clicks, b_impr, b_pos, a_clicks, a_impr, a_pos)
            lost_by[tag] += round(-change)
        out.append(
            {
                "query": q,
                "before_clicks": int(b_clicks),
                "after_clicks": round(a_clicks),
                "before_impressions": int(b_impr),
                "after_impressions": round(a_impr),
                "before_position": b_pos,
                "after_position": a_pos,
                "change": round(change),
                "tag": tag,
            }
        )
    out.sort(key=lambda r: (-abs(r["change"]), r["change"], r["query"]))
    return out, lost_by


# ---------- downloadable report ----------

REPORT_KEYWORDS = 10  # lost keywords listed per hurt page
CAUSE_LABEL = {"ranking": "Lost rankings", "gone": "Gone from search", "ctr": "Lower CTR", "demand": "Fewer searches"}
TAG_LABEL = {**CAUSE_LABEL, "gone": "No longer shown"}


def _pos(p: float | None) -> str:
    return f"{p:.1f}" if p is not None else "not shown"


def _pct(change: float | None) -> str:
    return f"{change:+.0%}" if change is not None else "—"


def _cell(s: str) -> str:
    return s.replace("|", "\\|").replace("\n", " ")


def _impact_table(rows: list[dict]) -> list[str]:
    return ["", "| Page | Type | Clicks before → after | vs expected | Position before → after |", "|---|---|---|---|---|"] + [
        f"| {_cell(r['page'])} | {r['type']} | {r['before_clicks']:,} → {r['after_clicks']:,} | "
        f"{r['vs_expected']:+,} | {_pos(r['before_position'])} → {_pos(r['after_position'])} |"
        for r in rows
    ]


def report_markdown(site: str, impact: dict, keywords: dict[str, list[dict]]) -> str:
    """The update's impact as Markdown: every hurt page with its cause, what to do, checklist and lost keywords —
    to read, share, or hand to an AI assistant. `impact` is the update_impact response as a dict."""
    u, s, d = impact["update"], impact["update"]["site"], impact["definitions"]
    rollout = f"{u['begin']:%b %d, %Y} – " + (f"{u['end']:%b %d, %Y}" if u["end"] else "still rolling out")
    after = f"after, {u['after_days']} days" + (
        f", scaled to {impact['window']} days" if u["after_days"] < impact["window"] else ""
    )
    lines = [
        f"# {u['name']} — impact on {site}",
        "",
        f"- **Update:** Google {u['kind']} update, rolled out {rollout} ({u['url']})",
        f"- **Compared:** {u['before_start']:%b %d} – {u['before_end']:%b %d, %Y} (before) vs "
        f"{u['after_start']:%b %d} – {u['after_end']:%b %d, %Y} ({after})",
    ]
    if s:
        lines.append(
            f"- **Whole site:** {s['before_clicks']:,} → {s['after_clicks']:,} clicks ({_pct(s['change'])}), "
            f"average position {_pos(s['before_position'])} → {_pos(s['after_position'])}"
        )
    if u["overlaps"]:
        lines.append(f"- **Rolling out in the same weeks:** {', '.join(u['overlaps'])} — their effects mix")
    lines.append(
        f"- **Rule:** a page is listed when its clicks fell {d['click_change']:.0%}+ below what the site-wide change "
        f"predicts (\"expected\"), from {d['min_clicks']}+ clicks before. Its cause is what most of its lost keyword "
        "clicks share. Search Console data; searches Google hides aren't in the keyword lists."
    )
    if impact.get("keywords_error"):
        lines.append(f"- **Note:** {impact['keywords_error']}")
    if u["note"]:
        lines += ["", "## What Google said", "", u["note"].strip()]

    lines += ["", f"## Pages hurt — what to fix ({len(impact['hurt'])})"]
    if not impact["hurt"]:
        lines += ["", "No page lost clicks beyond the site-wide change."]
    for i, r in enumerate(impact["hurt"], 1):
        a = r["advice"] or {}
        lines += [
            "",
            f"### {i}. {r['page']}",
            "",
            f"- **Type:** {r['type']} · **Cause:** {CAUSE_LABEL[r['cause']]}",
            f"- **Clicks:** {r['before_clicks']:,} → {r['after_clicks']:,} ({_pct(r['change'])}); expected "
            f"{r['expected_clicks']:,}, so {r['vs_expected']:+,} vs expected",
            f"- **Impressions:** {r['before_impressions']:,} → {r['after_impressions']:,} · **Position:** "
            f"{_pos(r['before_position'])} → {_pos(r['after_position'])}",
        ]
        lost = ", ".join(f"{CAUSE_LABEL[k].lower()} {v:,}" for k, v in (r.get("lost_by") or {}).items() if v)
        if lost:
            lines.append(f"- **Clicks lost to:** {lost}")
        if a.get("summary"):
            lines.append(f"- **What happened:** {a['summary']}")
        if a.get("action"):
            lines.append(f"- **What to do:** {a['action']}")
        if ins := r.get("inspection"):
            lines.append(f"- **Last URL inspection:** {ins['coverage_state'] or ins['verdict'] or 'unknown'}")
        if a.get("checklist"):
            lines += ["", "Checklist:", ""] + [f"- [ ] {c}" for c in a["checklist"]]
        lost_kw = [k for k in keywords.get(r["page"], []) if k["change"] < 0][:REPORT_KEYWORDS]
        if lost_kw:
            lines += [
                "",
                "Keywords it lost:",
                "",
                "| Keyword | Clicks before → after | Position before → after | Why |",
                "|---|---|---|---|",
            ] + [
                f"| {_cell(k['query'])} | {k['before_clicks']:,} → {k['after_clicks']:,} | "
                f"{_pos(k['before_position'])} → {_pos(k['after_position'])} | {TAG_LABEL.get(k['tag'], k['tag'])} |"
                for k in lost_kw
            ]

    if impact["not_update"]:
        lines += [
            "",
            f"## Not the update — fewer searches ({len(impact['not_update'])})",
            "",
            "These pages kept their position; fewer people searched for their keywords. Nothing to fix on the page.",
        ] + _impact_table(impact["not_update"])
    if impact["gained"]:
        lines += ["", f"## Pages that gained ({len(impact['gained'])})"] + _impact_table(impact["gained"])
    return "\n".join(lines) + "\n"
