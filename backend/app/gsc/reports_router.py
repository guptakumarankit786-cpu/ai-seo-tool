from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.gsc import reports
from app.models import Ga4Property, GscDailyMetric

router = APIRouter(prefix="/api/reports", tags=["reports"])

DbDep = Annotated[Session, Depends(get_db)]


class Search(BaseModel):
    clicks: int
    impressions: int
    ctr: float
    position: float | None


class Ga4(BaseModel):
    sessions: int
    orders: int
    revenue: float
    key_events: int


class ClientRow(BaseModel):
    host: str
    property_id: int
    site_url: str
    data_end: date
    complete: bool  # the month is fully stored
    search: Search | None  # null when none of the month is stored
    search_prev: Search | None  # null when that month isn't fully stored
    search_year: Search | None
    ga4_name: str | None = None  # null when no GA4 property is linked
    currency: str | None = None
    ga4: Ga4 | None = None
    ga4_prev: Ga4 | None = None
    ga4_year: Ga4 | None = None
    ga4_error: str | None = None


class MonthlyOut(BaseModel):
    month: date  # first day of the reported month
    start: date
    end: date
    prev_start: date
    prev_end: date
    year_start: date
    year_end: date
    months: list[date]  # months that can be picked, newest first
    clients: list[ClientRow]


def _month(month: Annotated[str | None, Query(pattern=r"^\d{4}-\d{2}$", description="YYYY-MM; default last full month")] = None):
    return date.fromisoformat(f"{month}-01") if month else None


@router.get("/monthly", response_model=MonthlyOut)
def monthly(db: DbDep, month: Annotated[date | None, Depends(_month)]):
    """Every client with stored data: Search Console totals and GA4 organic (search, Shopping, video) for one
    calendar month vs the month before and the same month last year."""
    first, last = db.execute(select(func.min(GscDailyMetric.date), func.max(GscDailyMetric.date))).one()
    if not last:
        raise HTTPException(404, "No search data synced yet")
    newest = reports.last_full_month(last)
    month = month or newest
    if month > newest or month < first.replace(day=1):
        raise HTTPException(422, "No stored data for that month")
    w = reports.windows(month)
    full_search = reports.search_totals(db, w)
    picked = reports.clients(db, full_search)
    g4_ids = {g for _, _, g in picked if g}
    g4_props = {g.id: g for g in db.query(Ga4Property).filter(Ga4Property.id.in_(g4_ids)).all()} if g4_ids else {}
    g4 = reports.ga4_totals(db, list(g4_props.values()), w)

    rows = []
    for host, p, g_id in picked:
        s = full_search[p.id]
        row = ClientRow(
            host=host,
            property_id=p.id,
            site_url=p.site_url,
            data_end=s["last"],
            complete=s["now"] is not None,
            search=s["now"] or s["partial"],
            search_prev=s["prev"],
            search_year=s["year"],
        )
        if g_id:
            g, t = g4_props[g_id], g4[g_id]
            row.ga4_name = g.display_name
            if "error" in t:
                row.ga4_error = t["error"]
            else:
                row.currency = t["currency"]
                row.ga4, row.ga4_prev, row.ga4_year = (Ga4(**{k: round(v, 2) if k == "revenue" else int(v) for k, v in t[w_].items()}) for w_ in reports.WINDOWS)
        rows.append(row)
    rows.sort(key=lambda r: -(r.search.clicks if r.search else 0))

    months, m = [], newest
    while m >= first.replace(day=1) and len(months) < 18:
        months.append(m)
        m = reports.windows(m)["prev"][0]
    return MonthlyOut(
        month=month,
        start=w["now"][0],
        end=w["now"][1],
        prev_start=w["prev"][0],
        prev_end=w["prev"][1],
        year_start=w["year"][0],
        year_end=w["year"][1],
        months=months,
        clients=rows,
    )
