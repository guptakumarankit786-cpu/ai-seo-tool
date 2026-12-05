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


def page_impact(db: Session, property_id: int, w: dict, site: dict) -> tuple[list[dict], list[dict]]:
    """Pages that lost (hurt) and gained clicks beyond the site-wide change, biggest change first."""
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
    hurt, gained = [], []
    for page, b_clicks, b_impr, b_wpos, a_clicks, a_impr, a_wpos in rows:
        b_clicks, b_impr, a_impr = b_clicks or 0, b_impr or 0, a_impr or 0
        after = (a_clicks or 0) * scale
        expected = b_clicks * ratio
        b_pos = b_wpos / b_impr if b_impr else None
        a_pos = a_wpos / a_impr if a_impr else None
        row = {
            "page": page,
            "type": page_type(page),
            "before_clicks": int(b_clicks),
            "after_clicks": round(after),
            "expected_clicks": round(expected),
            "change": (after - b_clicks) / b_clicks if b_clicks else None,
            "vs_expected": round(after - expected),
            "before_impressions": int(b_impr),
            "after_impressions": round(a_impr * scale),
            "before_position": b_pos,
            "after_position": a_pos,
        }
        if (
            b_clicks >= MIN_CLICKS
            and after <= (1 - CLICK_CHANGE) * expected
            and (a_pos is None or (b_pos is not None and a_pos - b_pos >= POSITION_CHANGE))
        ):
            hurt.append(row)
        elif (
            after >= MIN_CLICKS
            and after >= (1 + CLICK_CHANGE) * expected
            and b_pos is not None
            and a_pos is not None
            and b_pos - a_pos >= POSITION_CHANGE
        ):
            gained.append(row)
    hurt.sort(key=lambda r: (r["vs_expected"], r["page"]))
    gained.sort(key=lambda r: (-r["vs_expected"], r["page"]))
    return hurt, gained
