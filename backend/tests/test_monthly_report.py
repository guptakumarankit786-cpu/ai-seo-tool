"""Monthly all-clients report: month windows, Search Console totals, brand grouping, GA4 organic per window."""
from datetime import date, timedelta

import pytest

from app.gsc import google_api, reports
from app.models import Ga4Property, GscDailyMetric, GscProperty

URL = "/api/reports/monthly"


def seed(db, prop, start: date, end: date, clicks=10):
    d = start
    while d <= end:
        db.add(GscDailyMetric(property_id=prop.id, date=d, clicks=clicks, impressions=100, ctr=clicks / 100, position=5.0))
        d += timedelta(days=1)
    db.commit()


@pytest.fixture
def setup(db, connection, prop, fake_google, monkeypatch):
    seed(db, prop, date(2025, 10, 1), date(2026, 12, 2))  # data ends Dec 2 -> November is the last full month
    www = GscProperty(connection_id=connection.id, site_url="https://www.example.com/", permission_level="siteOwner")
    other = GscProperty(connection_id=connection.id, site_url="sc-domain:other.example", permission_level="siteOwner")
    db.add_all([www, other])
    db.commit()
    seed(db, www, date(2026, 11, 1), date(2026, 11, 30), clicks=1)  # same brand, fewer clicks: not the brand's row
    seed(db, other, date(2026, 10, 15), date(2026, 11, 30), clicks=2)
    g = Ga4Property(connection_id=connection.id, property="properties/1", display_name="Example GA4", account_name="Example")
    db.add(g)
    db.commit()
    www.ga4_property_id = g.id  # linked on another property of the brand
    db.commit()
    bodies = []

    def report(token, name, body):
        bodies.append(body)
        values = {"now": (120, 3, 900.5, 7), "prev": (100, 2, 500.0, 5), "year": (60, 1, 100.0, 2)}
        return {"currency": "INR", "totals": None, "range_totals": {}, "rows": [
            {"dimensionValues": [{"value": k}], "metricValues": [{"value": str(v)} for v in vals]} for k, vals in values.items()
        ]}

    monkeypatch.setattr(google_api, "ga4_run_report", report)
    return bodies


def test_month_windows():
    w = reports.windows(date(2026, 3, 1))
    assert w == {
        "now": (date(2026, 3, 1), date(2026, 3, 31)),
        "prev": (date(2026, 2, 1), date(2026, 2, 28)),
        "year": (date(2025, 3, 1), date(2025, 3, 31)),
    }
    assert reports.last_full_month(date(2026, 12, 2)) == date(2026, 11, 1)
    assert reports.last_full_month(date(2026, 11, 30)) == date(2026, 11, 1)


def test_monthly_report(client, setup):
    body = client.get(URL).json()
    assert body["month"] == "2026-11-01" and (body["prev_start"], body["year_end"]) == ("2026-10-01", "2025-11-30")
    assert body["months"][0] == "2026-11-01" and body["months"][-1] == "2025-10-01"
    hosts = [c["host"] for c in body["clients"]]
    assert hosts == ["example.com", "other.example"]  # one row per brand, most clicks first
    ex, other = body["clients"]
    assert ex["site_url"] == "sc-domain:example.com" and ex["complete"]
    assert (ex["search"]["clicks"], ex["search_prev"]["clicks"], ex["search_year"]["clicks"]) == (300, 310, 300)
    assert ex["search"]["ctr"] == 0.1 and ex["search"]["position"] == 5.0
    assert ex["ga4_name"] == "Example GA4" and ex["currency"] == "INR"
    assert (ex["ga4"]["sessions"], ex["ga4"]["orders"], ex["ga4"]["revenue"]) == (120, 3, 900.5)
    assert (ex["ga4_prev"]["sessions"], ex["ga4_year"]["sessions"]) == (100, 60)
    # Organic only, three named date ranges in one call.
    assert [r["name"] for r in setup[0]["dateRanges"]] == ["now", "prev", "year"]
    assert setup[0]["dimensionFilter"]["filter"]["inListFilter"]["values"] == ["Organic Search", "Organic Shopping", "Organic Video"]
    # Data starts mid-October: no month before, no year before; no GA4 link.
    assert other["search"]["clicks"] == 60 and other["search_prev"] is None and other["search_year"] is None
    assert other["ga4_name"] is None and other["ga4"] is None


def test_partly_stored_month_is_flagged(client, db, setup):
    body = client.get(URL, params={"month": "2026-10"}).json()
    other = next(c for c in body["clients"] if c["host"] == "other.example")
    assert not other["complete"] and other["search"]["clicks"] == 34  # stored from Oct 15: 17 days x 2
    ex = client.get(URL, params={"month": "2025-10"}).json()["clients"][0]
    assert ex["complete"] and ex["search_prev"] is None  # September 2025 isn't stored


def test_ga4_error_keeps_the_row(client, setup, monkeypatch):
    def fail(token, name, body):
        raise google_api.GoogleAPIError("403 no access")

    monkeypatch.setattr(google_api, "ga4_run_report", fail)
    ex = client.get(URL).json()["clients"][0]
    assert ex["search"]["clicks"] == 300 and ex["ga4"] is None and "403" in ex["ga4_error"]


def test_month_out_of_range(client, setup):
    assert client.get(URL, params={"month": "2026-12"}).status_code == 422  # December isn't complete
    assert client.get(URL, params={"month": "2024-01"}).status_code == 422
    assert client.get(URL, params={"month": "Nov"}).status_code == 422


def test_no_data(client, prop):
    assert client.get(URL).status_code == 404
