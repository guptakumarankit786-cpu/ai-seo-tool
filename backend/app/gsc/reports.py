"""Monthly report across all clients: Search Console totals and GA4 organic per client, for one calendar month
compared with the month before and the same month last year."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.gsc import ga4, google_api
from app.models import Ga4Property, GoogleConnection, GscProperty

GA4_METRICS = ("sessions", "ecommercePurchases", "purchaseRevenue", "keyEvents")
GA4_FIELDS = ("sessions", "orders", "revenue", "key_events")
WINDOWS = ("now", "prev", "year")


def month_bounds(month: date) -> tuple[date, date]:
    """First and last day of the month `month` falls in."""
    start = month.replace(day=1)
    return start, (start + timedelta(days=32)).replace(day=1) - timedelta(days=1)


def windows(month: date) -> dict[str, tuple[date, date]]:
    """The month, the month before, and the same month last year."""
    now = month_bounds(month)
    prev = month_bounds(now[0] - timedelta(days=1))
    year = month_bounds(now[0].replace(year=now[0].year - 1))
    return {"now": now, "prev": prev, "year": year}


def last_full_month(data_end: date) -> date:
    """The newest calendar month the stored data covers completely."""
    nxt = data_end + timedelta(days=1)
    return (nxt.replace(day=1) - timedelta(days=1)).replace(day=1)


def search_totals(db: Session, w: dict[str, tuple[date, date]]) -> dict[int, dict]:
    """Per property: clicks / impressions / CTR / position per window (None when the window isn't fully stored),
    plus "partial": the reported month's days that are stored (None when none are)."""
    params = {f"{k}_{e}": v[i] for k, v in w.items() for i, e in enumerate(("s", "e"))}
    cols = ",\n".join(
        f"sum(clicks) filter (where date between :{k}_s and :{k}_e) as {k}_clicks, "
        f"sum(impressions) filter (where date between :{k}_s and :{k}_e) as {k}_impr, "
        f"sum(position * impressions) filter (where date between :{k}_s and :{k}_e) as {k}_posw"
        for k in WINDOWS
    )
    rows = db.execute(
        text(f"select property_id, min(date) as first, max(date) as last, {cols} from gsc_daily_metrics group by property_id"),
        params,
    ).mappings()
    out = {}
    for r in rows:
        out[r["property_id"]] = {"first": r["first"], "last": r["last"]}
        for k, (s, e) in w.items():
            impr = r[f"{k}_impr"] or 0
            totals = {
                "clicks": int(r[f"{k}_clicks"] or 0),
                "impressions": int(impr),
                "ctr": (r[f"{k}_clicks"] or 0) / impr if impr else 0.0,
                "position": r[f"{k}_posw"] / impr if impr else None,
            }
            out[r["property_id"]][k] = totals if r["first"] <= s and r["last"] >= e else None
            if k == "now":
                out[r["property_id"]]["partial"] = totals if r["now_clicks"] is not None else None
    return out


def _ga4_month(token: str, g: Ga4Property, w: dict[str, tuple[date, date]]) -> dict:
    """Organic sessions / orders / revenue / key events per window from one runReport (3 date ranges)."""
    report = google_api.ga4_run_report(
        token,
        g.property,
        {
            "dateRanges": [{"startDate": s.isoformat(), "endDate": e.isoformat(), "name": k} for k, (s, e) in w.items()],
            "metrics": [{"name": m} for m in GA4_METRICS],
            "dimensionFilter": ga4.ORGANIC,
        },
    )
    out = {k: dict.fromkeys(GA4_FIELDS, 0.0) for k in w}
    for r in report["rows"]:
        out[r["dimensionValues"][-1]["value"]] = {f: float(m["value"]) for f, m in zip(GA4_FIELDS, r["metricValues"])}
    return {"currency": report["currency"], **out}


def ga4_totals(db: Session, props: list[Ga4Property], w: dict[str, tuple[date, date]]) -> dict[int, dict]:
    """{ga4 property id: totals or {"error": …}} — one GA4 call per property, 8 at a time, cached 1 h."""
    tokens: dict[int, str | Exception] = {}
    for g in props:
        if g.connection_id not in tokens:
            try:
                tokens[g.connection_id] = google_api.access_token_for(db, db.get(GoogleConnection, g.connection_id))
            except google_api.GoogleAPIError as exc:
                tokens[g.connection_id] = exc

    def one(g: Ga4Property) -> tuple[int, dict]:
        token = tokens[g.connection_id]
        try:
            if isinstance(token, Exception):
                raise token
            key = ("month", g.property, w["now"][0])
            return g.id, ga4._cached(key, lambda: _ga4_month(token, g, w))
        except google_api.GoogleAPIError as exc:
            return g.id, {"error": f"Couldn't read GA4: {exc}"[:200]}

    with ThreadPoolExecutor(max_workers=8) as pool:
        return dict(pool.map(one, props))


def clients(db: Session, search: dict[int, dict]) -> list[tuple[str, GscProperty, int | None]]:
    """One property per brand (site host) that has stored data: the one with the most clicks this month, else the
    newest data. A brand's GA4 link falls back to any of its properties' link."""
    brands: dict[str, list[GscProperty]] = {}
    for p in db.query(GscProperty).filter(GscProperty.id.in_(search)).all():
        brands.setdefault(ga4.site_host(p.site_url), []).append(p)

    def rank(p: GscProperty):
        s = search[p.id]
        return ((s["partial"] or {}).get("clicks", -1), s["last"], p.site_url.startswith("sc-domain:"))

    out = []
    for host, props in sorted(brands.items()):
        best = max(props, key=rank)
        ga4_id = best.ga4_property_id or next((p.ga4_property_id for p in props if p.ga4_property_id), None)
        out.append((host, best, ga4_id))
    return out
