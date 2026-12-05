from datetime import date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.gsc import ga4, google_api, opportunities, pages, updates
from app.models import GoogleUpdate, GscDailyMetric, GscProperty, GscUrlInspection

router = APIRouter(prefix="/api/gsc/properties/{property_id}", tags=["google-updates"])

DbDep = Annotated[Session, Depends(get_db)]


def _window(window: Annotated[int, Query(description="Days compared before and after the update: 14 or 28")] = 28) -> int:
    if window not in updates.WINDOWS:
        raise HTTPException(422, "window must be 14 or 28 days")
    return window


Window = Annotated[int, Depends(_window)]
Status = Literal["ready", "too_early", "no_history"]
Cause = Literal["ranking", "gone", "ctr", "demand"]


class SiteChange(BaseModel):
    before_clicks: int
    after_clicks: int  # scaled to the window length when fewer days are stored after the update
    change: float | None
    before_position: float | None
    after_position: float | None


class UpdateOut(BaseModel):
    id: str
    name: str
    kind: Literal["core", "spam"]
    begin: datetime
    end: datetime | None  # null while rolling out
    url: str
    note: str | None
    before_start: date
    before_end: date
    after_start: date
    after_end: date
    after_days: int
    ready_on: date  # the stored data must reach this day before pages are judged
    status: Status
    overlaps: list[str]  # other updates rolling out in the same windows
    site: SiteChange | None  # null unless ready


class UpdatesOut(BaseModel):
    window: int
    data_start: date | None
    data_end: date | None
    feed_error: str | None
    updates: list[UpdateOut]  # newest first


class Advice(BaseModel):
    summary: str  # what happened to the page
    action: str  # what to do
    checklist: list[str]  # for its page type and the kind of update (ranking losses only)


class Inspection(BaseModel):
    coverage_state: str | None
    verdict: str | None
    inspected_at: datetime | None


class ImpactPage(BaseModel):
    page: str
    type: pages.PageType
    before_clicks: int
    after_clicks: int
    expected_clicks: int  # the before clicks moved by the site-wide change
    change: float | None
    vs_expected: int
    before_impressions: int
    after_impressions: int
    before_position: float | None
    after_position: float | None  # null when the page no longer shows in search
    cause: Cause
    lost_by: dict[str, int] | None = None  # clicks its keywords lost per reason (ranking, gone, ctr, demand)
    advice: Advice | None = None  # pages hurt and not caused by the update only
    inspection: Inspection | None = None  # the page's latest URL inspection, for pages gone from search


class Definitions(BaseModel):
    min_after_days: int
    min_clicks: int
    click_change: float
    position_change: float


class ImpactOut(BaseModel):
    window: int
    update: UpdateOut
    definitions: Definitions
    hurt: list[ImpactPage]  # lost rankings, gone from search, or fewer clicks at the same rank
    not_update: list[ImpactPage]  # lost clicks only because fewer people searched
    keywords_error: str | None = None  # Google's keyword data couldn't be read: causes come from page totals
    gained: list[ImpactPage]


def _data_range(db: Session, property_id: int) -> tuple[date | None, date | None]:
    return db.execute(
        select(func.min(GscDailyMetric.date), func.max(GscDailyMetric.date)).where(GscDailyMetric.property_id == property_id)
    ).one()


def _describe(db: Session, prop: GscProperty, u: GoogleUpdate, window: int, data: tuple, all_updates: list) -> UpdateOut:
    w = updates.windows(u, window, data[1])
    st = updates.status(w, *data)
    return UpdateOut(
        id=u.id,
        name=u.name,
        kind=u.kind,
        begin=u.begin,
        end=u.end,
        url=u.url,
        note=u.note,
        status=st,
        overlaps=updates.overlaps(u, w, all_updates),
        site=SiteChange(**updates.site_change(db, prop.id, w)) if st == "ready" else None,
        **w,
    )


def _prop(db: Session, property_id: int) -> GscProperty:
    prop = db.get(GscProperty, property_id)
    if not prop:
        raise HTTPException(404, "Property not found")
    return prop


def _all(db: Session) -> list[GoogleUpdate]:
    return list(db.scalars(select(GoogleUpdate).order_by(GoogleUpdate.begin.desc())))


@router.get("/google-updates", response_model=UpdatesOut)
def google_updates(property_id: int, db: DbDep, window: Window):
    """Google's core and spam updates, with this site's clicks before and after each one."""
    prop = _prop(db, property_id)
    feed_error = updates.refresh(db)
    data = _data_range(db, prop.id)
    items = _all(db)
    return UpdatesOut(
        window=window,
        data_start=data[0],
        data_end=data[1],
        feed_error=feed_error,
        updates=[_describe(db, prop, u, window, data, items) for u in items],
    )


def _keyword_entries(db: Session, prop: GscProperty, w: dict) -> tuple[int, int]:
    """The query+page pulls for the before and after windows (from Google the first time, then cached)."""
    before = opportunities.cached_entry(db, prop, w["before_start"], w["before_end"]).id
    after = opportunities.cached_entry(db, prop, w["after_start"], w["after_end"]).id
    return before, after


@router.get("/google-updates/{update_id}", response_model=ImpactOut)
def update_impact(property_id: int, update_id: str, db: DbDep, window: Window):
    """The pages that lost (and gained) clicks after one update, beyond the site-wide change."""
    prop = _prop(db, property_id)
    u = db.get(GoogleUpdate, update_id)
    if not u:
        raise HTTPException(404, "Update not found")
    data = _data_range(db, prop.id)
    out = _describe(db, prop, u, window, data, _all(db))
    hurt, not_update, gained = (
        updates.page_impact(db, prop.id, updates.windows(u, window, data[1]), out.site.model_dump())
        if out.site
        else ([], [], [])
    )
    keywords_error = None
    if out.site:
        w = updates.windows(u, window, data[1])
        try:
            entries = _keyword_entries(db, prop, w)
            pages_lost = [r["page"] for r in hurt + not_update]
            hurt, not_update = updates.with_keyword_causes(
                hurt, not_update, updates.page_keywords(db, *entries, pages_lost), window, w["after_days"]
            )
        except google_api.GoogleAPIError as exc:
            keywords_error = f"Couldn't read Google's keyword data ({exc}); causes come from page totals."[:300]
    for r in hurt + not_update:
        r["advice"] = updates.advice(r["cause"], u.kind, r["type"])
    gone = [r["page"] for r in hurt if r["cause"] == "gone"]
    inspections = {
        i.url: i
        for i in db.scalars(select(GscUrlInspection).where(GscUrlInspection.property_id == prop.id, GscUrlInspection.url.in_(gone)))
    } if gone else {}
    for r in hurt:
        if i := inspections.get(r["page"]):
            r["inspection"] = Inspection(coverage_state=i.coverage_state, verdict=i.verdict, inspected_at=i.inspected_at)
    return ImpactOut(
        window=window,
        update=out,
        definitions=Definitions(
            min_after_days=updates.MIN_AFTER_DAYS,
            min_clicks=updates.MIN_CLICKS,
            click_change=updates.CLICK_CHANGE,
            position_change=updates.POSITION_CHANGE,
        ),
        hurt=[ImpactPage(**r) for r in hurt],
        not_update=[ImpactPage(**r) for r in not_update],
        keywords_error=keywords_error,
        gained=[ImpactPage(**r) for r in gained],
    )


# ---------- keywords behind one page's change ----------


class KeywordChange(BaseModel):
    query: str
    before_clicks: int
    after_clicks: int  # scaled to the window length
    before_impressions: int
    after_impressions: int
    before_position: float | None
    after_position: float | None  # null when the page no longer shows for this search
    change: int
    tag: Literal["ranking", "gone", "ctr", "demand", "up", "steady", "new"]


class KeywordsOut(BaseModel):
    page: str
    total: int  # keywords Google reported for the page in either window
    lost_by: dict[str, int]  # clicks lost per reason (ranking, gone, ctr, demand)
    items: list[KeywordChange]  # biggest loss first
    error: str | None = None


@router.get("/google-updates/{update_id}/keywords", response_model=KeywordsOut)
def update_keywords(property_id: int, update_id: str, db: DbDep, window: Window, page: Annotated[str, Query(min_length=1)]):
    """One page's keywords before vs after an update: which searches it lost and why."""
    prop = _prop(db, property_id)
    u = db.get(GoogleUpdate, update_id)
    if not u:
        raise HTTPException(404, "Update not found")
    w = updates.windows(u, window, _data_range(db, prop.id)[1])
    if w["after_days"] <= 0:
        raise HTTPException(422, "No stored days after this update yet")
    try:
        entries = _keyword_entries(db, prop, w)
    except google_api.GoogleAPIError as exc:
        return KeywordsOut(page=page, total=0, lost_by={}, items=[], error=f"Couldn't read Google: {exc}"[:300])
    items, lost_by = updates.keyword_change(*updates.page_keywords(db, *entries, [page])[page], window, w["after_days"])
    return KeywordsOut(page=page, total=len(items), lost_by=lost_by, items=items[: updates.KEYWORD_LIMIT])


@router.get("/google-updates/{update_id}/report")
def update_report(property_id: int, update_id: str, db: DbDep, window: Window):
    """The update's impact as a Markdown file: pages hurt with cause, what to do, checklist and lost keywords."""
    impact = update_impact(property_id, update_id, db, window)
    prop = _prop(db, property_id)
    keywords: dict[str, list[dict]] = {}
    if impact.hurt and not impact.keywords_error:
        w = updates.windows(db.get(GoogleUpdate, update_id), window, _data_range(db, prop.id)[1])
        entries = _keyword_entries(db, prop, w)  # already pulled and cached by update_impact above
        per_page = updates.page_keywords(db, *entries, [r.page for r in impact.hurt])
        keywords = {p: updates.keyword_change(*rows, window, w["after_days"])[0] for p, rows in per_page.items()}
    host = ga4.site_host(prop.site_url) or "site"
    body = updates.report_markdown(host, impact.model_dump(), keywords)
    name = f"{update_id}-{host}-{window}d.md"
    return Response(
        body, media_type="text/markdown; charset=utf-8", headers={"Content-Disposition": f'attachment; filename="{name}"'}
    )
