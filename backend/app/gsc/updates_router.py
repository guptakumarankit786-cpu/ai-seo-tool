from datetime import date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.gsc import pages, updates
from app.models import GoogleUpdate, GscDailyMetric, GscProperty

router = APIRouter(prefix="/api/gsc/properties/{property_id}", tags=["google-updates"])

DbDep = Annotated[Session, Depends(get_db)]
def _window(window: Annotated[int, Query(description="Days compared before and after the update: 14 or 28")] = 28) -> int:
    if window not in updates.WINDOWS:
        raise HTTPException(422, "window must be 14 or 28 days")
    return window


Window = Annotated[int, Depends(_window)]
Status = Literal["ready", "too_early", "no_history"]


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


class Definitions(BaseModel):
    min_after_days: int
    min_clicks: int
    click_change: float
    position_change: float


class ImpactOut(BaseModel):
    window: int
    update: UpdateOut
    definitions: Definitions
    hurt: list[ImpactPage]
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


@router.get("/google-updates/{update_id}", response_model=ImpactOut)
def update_impact(property_id: int, update_id: str, db: DbDep, window: Window):
    """The pages that lost (and gained) clicks after one update, beyond the site-wide change."""
    prop = _prop(db, property_id)
    u = db.get(GoogleUpdate, update_id)
    if not u:
        raise HTTPException(404, "Update not found")
    data = _data_range(db, prop.id)
    out = _describe(db, prop, u, window, data, _all(db))
    hurt, gained = (
        updates.page_impact(db, prop.id, updates.windows(u, window, data[1]), out.site.model_dump())
        if out.site
        else ([], [])
    )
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
        gained=[ImpactPage(**r) for r in gained],
    )
