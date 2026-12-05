"""Google updates: the Search Status feed, before / after windows, and pages hurt or helped."""
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from app.gsc import google_api, updates
from app.models import GoogleUpdate, GscDailyMetric, GscPageMetric
from tests.conftest import days_ago

SITE = "https://example.com"
LIST = "/api/gsc/properties/{}/google-updates"
# A core update that rolled out over 3 days, 40 days ago; 28-day windows either side fit in the stored data.
BEGIN = days_ago(40)
END = BEGIN + timedelta(days=2)


def incident(id_, name, begin, end=None, service="Ranking"):
    return {
        "id": id_,
        "external_desc": name,
        "service_name": service,
        "begin": f"{begin.isoformat()}T16:00:00+00:00",
        "end": f"{end.isoformat()}T08:00:00+00:00" if end else None,
        "uri": f"incidents/{id_}",
        "updates": [
            {"when": f"{begin.isoformat()}T16:01:00+00:00", "text": f"Released the {name}."},
            {"when": f"{(end or begin).isoformat()}T09:00:00+00:00", "text": "The rollout was complete."},
        ],
    }


FEED = [
    incident("core1", "Test core update", BEGIN, END),
    incident("spam1", "Test spam update", days_ago(200), days_ago(198)),
    incident("disc1", "Test Discover update", days_ago(100), days_ago(90)),  # not web rankings
    incident("out1", "Serving was experiencing an issue", days_ago(50), days_ago(50), service="Serving"),
]


@pytest.fixture
def feed(monkeypatch):
    calls = []
    monkeypatch.setattr(updates, "_last_refresh", None)
    monkeypatch.setattr(updates, "fetch_feed", lambda: calls.append(1) or FEED)
    return calls


def add_days(db, prop, page, start, days, clicks, impressions, position):
    for i in range(days):
        day = start + timedelta(days=i)
        db.add(
            GscPageMetric(
                property_id=prop.id, date=day, page=SITE + page, clicks=clicks, impressions=impressions,
                ctr=clicks / impressions if impressions else 0, position=position,
            )
        )


@pytest.fixture
def seeded(db, prop):
    """Site flat at 100 clicks/day; one page sinks after the update, one rises, one dips with the site."""
    for i in range(120):
        db.add(GscDailyMetric(property_id=prop.id, date=days_ago(3 + i), clicks=100, impressions=1000, ctr=0.1, position=5))
    before = BEGIN - timedelta(days=28)
    after = END + timedelta(days=1)
    # page, clicks/day before, position before, clicks/day after, position after
    for page, b_clicks, b_pos, a_clicks, a_pos in [
        ("/blogs/news/hurt", 10, 3.0, 4, 6.0),  # -60%, 3 places worse
        ("/products/up", 2, 9.0, 6, 4.0),  # +200%, 5 places better
        ("/collections/flat", 5, 4.0, 5, 4.0),
        ("/pages/small", 0, 8.0, 0, 20.0),  # too few clicks to judge
        ("/blogs/news/same-rank", 10, 3.0, 5, 3.1),  # clicks fell, position held: judged by its keywords
    ]:
        add_days(db, prop, page, before, 28, b_clicks, 100, b_pos)
        add_days(db, prop, page, after, 28, a_clicks, 100, a_pos)
    add_days(db, prop, "/blogs/news/gone", before, 28, 3, 50, 5.0)  # gone from search after the update
    db.commit()
    return prop


def kw(query, page, clicks, impressions, position):
    return {"keys": [query, SITE + page], "clicks": clicks, "impressions": impressions, "position": position}


# Keyword+page data per window (28 days before, 28 days after). The hurt page lost its keyword's ranking;
# same-rank lost searches (impressions) at the same position; up gained rank.
BEFORE_KW = [
    kw("hurt topic", "/blogs/news/hurt", 280, 2800, 3.0),
    kw("same rank topic", "/blogs/news/same-rank", 280, 2800, 3.0),
    kw("up topic", "/products/up", 56, 2800, 9.0),
]
AFTER_KW = [
    kw("hurt topic", "/blogs/news/hurt", 112, 2800, 6.0),
    kw("same rank topic", "/blogs/news/same-rank", 140, 1400, 3.1),
    kw("up topic", "/products/up", 168, 2800, 4.0),
]


@pytest.fixture
def keyword_data(fake_google, monkeypatch):
    before_start = BEGIN - timedelta(days=28)
    calls = []

    def search_analytics(token, site_url, start, end, dimensions):
        calls.append((start, end, tuple(dimensions)))
        return BEFORE_KW if start == before_start else AFTER_KW

    monkeypatch.setattr(google_api, "search_analytics", search_analytics)
    return calls


def impact(client, prop, **params):
    resp = client.get(LIST.format(prop.id) + "/core1", params=params)
    assert resp.status_code == 200, resp.text
    return resp.json()


def get_list(client, prop, **params):
    resp = client.get(LIST.format(prop.id), params=params)
    assert resp.status_code == 200, resp.text
    return resp.json()


def test_kind_keeps_only_core_and_spam():
    assert updates.kind("March 2026 core update") == "core"
    assert updates.kind("June 2026 spam update") == "spam"
    assert updates.kind("February 2026 Discover update") is None
    assert updates.kind("Serving was experiencing an issue") is None


def test_feed_is_stored_and_filtered(client, db, prop, feed):
    body = get_list(client, prop)
    assert [u["id"] for u in body["updates"]] == ["core1", "spam1"]  # newest first
    core = body["updates"][0]
    assert core["kind"] == "core" and core["note"] == "Released the Test core update."
    assert core["url"] == "https://status.search.google.com/incidents/core1"
    assert db.get(GoogleUpdate, "core1").end is not None


def test_feed_is_read_at_most_every_six_hours(client, prop, feed):
    get_list(client, prop)
    get_list(client, prop)
    assert len(feed) == 1


def test_feed_failure_keeps_stored_updates(client, db, prop, monkeypatch):
    db.add(GoogleUpdate(id="old", name="Old core update", kind="core", begin=datetime(2025, 1, 1, tzinfo=UTC), end=None, url="u", note=None))
    db.commit()
    monkeypatch.setattr(updates, "_last_refresh", None)

    def boom():
        raise httpx.ConnectError("offline")

    monkeypatch.setattr(updates, "fetch_feed", boom)
    body = get_list(client, prop)
    assert body["feed_error"] and [u["id"] for u in body["updates"]] == ["old"]


def test_windows_before_and_after_the_rollout(client, seeded, feed):
    core = get_list(client, seeded)["updates"][0]
    assert core["before_start"] == (BEGIN - timedelta(days=28)).isoformat()
    assert core["before_end"] == (BEGIN - timedelta(days=1)).isoformat()
    assert core["after_start"] == (END + timedelta(days=1)).isoformat()
    assert core["after_days"] == 28 and core["status"] == "ready"
    assert core["site"]["change"] == 0 and core["site"]["before_clicks"] == 2800


def test_short_window_and_statuses(client, seeded, feed):
    body = get_list(client, seeded, window=14)
    core, spam = body["updates"]
    assert core["before_start"] == (BEGIN - timedelta(days=14)).isoformat() and core["after_days"] == 14
    assert spam["status"] == "no_history" and spam["site"] is None  # 200 days ago isn't stored


def test_too_early_while_rolling_out(db, seeded):
    update = GoogleUpdate(id="new", name="New core update", kind="core", begin=datetime.now(UTC) - timedelta(days=5), end=None, url="u", note=None)
    w = updates.windows(update, 28, days_ago(3))
    assert w["after_start"] == (datetime.now(UTC) - timedelta(days=5)).date()  # the days so far
    assert w["after_days"] < updates.MIN_AFTER_DAYS
    assert updates.status(w, days_ago(120), days_ago(3)) == "too_early"


def test_invalid_window(client, prop, feed):
    assert client.get(LIST.format(prop.id), params={"window": 30}).status_code == 422


def test_pages_hurt_and_gained(client, seeded, feed, keyword_data):
    get_list(client, seeded)
    body = impact(client, seeded)
    assert body["keywords_error"] is None
    hurt = {r["page"].removeprefix(SITE): r for r in body["hurt"]}
    gained = {r["page"].removeprefix(SITE): r for r in body["gained"]}
    not_update = {r["page"].removeprefix(SITE): r for r in body["not_update"]}
    assert set(hurt) == {"/blogs/news/hurt", "/blogs/news/gone"}
    assert set(gained) == {"/products/up"}
    assert set(not_update) == {"/blogs/news/same-rank"}  # fewer searches at the same rank: not the update
    r = hurt["/blogs/news/hurt"]
    assert (r["before_clicks"], r["after_clicks"], r["expected_clicks"], r["vs_expected"]) == (280, 112, 280, -168)
    assert r["before_position"] == 3.0 and r["after_position"] == 6.0
    assert r["cause"] == "ranking" and r["lost_by"]["ranking"] == 168
    gone = hurt["/blogs/news/gone"]
    assert gone["cause"] == "gone" and gone["after_position"] is None and gone["lost_by"] is None
    assert list(hurt) == ["/blogs/news/hurt", "/blogs/news/gone"]  # biggest loss first
    assert not_update["/blogs/news/same-rank"]["advice"]["checklist"] == []


def test_advice_per_cause_page_type_and_update(client, seeded, feed, keyword_data):
    get_list(client, seeded)
    hurt = {r["page"].removeprefix(SITE): r for r in impact(client, seeded)["hurt"]}
    blog = hurt["/blogs/news/hurt"]["advice"]
    assert blog["summary"] == updates.SUMMARY["ranking"]
    assert blog["checklist"] == updates.CHECKLIST["blogs"]
    assert "404" in hurt["/blogs/news/gone"]["advice"]["action"] and hurt["/blogs/news/gone"]["advice"]["checklist"] == []
    assert updates.advice("ranking", "spam", "products")["checklist"] == updates.CHECKLIST["spam"]
    assert updates.advice("ranking", "core", "home")["checklist"] == updates.CHECKLIST["site"]
    assert updates.advice("ctr", "core", "products")["checklist"] == []


def test_keyword_pulls_are_cached(client, seeded, feed, keyword_data):
    get_list(client, seeded)
    impact(client, seeded)
    impact(client, seeded)
    assert len(keyword_data) == 2  # before + after, pulled once


def test_page_totals_when_keywords_cant_be_read(client, seeded, feed, fake_google, monkeypatch):
    def boom(*args, **kwargs):
        raise google_api.GoogleAPIError("403 from www.googleapis.com: forbidden")

    monkeypatch.setattr(google_api, "search_analytics", boom)
    get_list(client, seeded)
    body = impact(client, seeded)
    assert "keyword data" in body["keywords_error"]
    hurt = {r["page"].removeprefix(SITE): r for r in body["hurt"]}
    # From page totals: same impressions at the same rank, fewer clicks → lower CTR
    assert hurt["/blogs/news/hurt"]["cause"] == "ranking" and hurt["/blogs/news/same-rank"]["cause"] == "ctr"


def test_cause_from_page_totals():
    assert updates.cause(100, 1000, 3.0, 50, 0, None) == "gone"
    assert updates.cause(100, 1000, 3.0, 50, 1000, 4.0) == "ranking"
    assert updates.cause(100, 1000, 3.0, 50, 500, 3.1) == "demand"  # half the searches, same CTR
    assert updates.cause(100, 1000, 3.0, 50, 1000, 3.1) == "ctr"  # same searches, half the clicks


def test_keyword_cause_follows_most_lost_clicks():
    assert updates.keyword_cause({"ranking": 10, "gone": 5, "ctr": 3, "demand": 14}, "ctr") == "ranking"
    assert updates.keyword_cause({"ranking": 2, "gone": 0, "ctr": 3, "demand": 14}, "ranking") == "demand"
    assert updates.keyword_cause({"ranking": 0, "gone": 0, "ctr": 0, "demand": 0}, "ctr") == "ctr"  # all hidden


def test_keywords_of_one_page(client, seeded, feed, keyword_data):
    get_list(client, seeded)
    resp = client.get(LIST.format(seeded.id) + "/core1/keywords", params={"page": SITE + "/blogs/news/hurt"})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["total"] == 1 and body["lost_by"]["ranking"] == 168
    k = body["items"][0]
    assert (k["query"], k["before_clicks"], k["after_clicks"], k["change"], k["tag"]) == ("hurt topic", 280, 112, -168, "ranking")


def test_site_wide_drop_is_not_blamed_on_the_update(client, db, seeded, feed, keyword_data):
    """When the whole site halves after the update, a page that halves too is just following the site."""
    after = END + timedelta(days=1)
    for row in db.query(GscDailyMetric).filter(GscDailyMetric.date >= after):
        row.clicks = 50
    db.commit()
    get_list(client, seeded)
    body = impact(client, seeded)
    assert body["update"]["site"]["change"] == -0.5
    hurt = {r["page"].removeprefix(SITE) for r in body["hurt"]}
    assert "/blogs/news/hurt" in hurt  # -60% beats the site's -50% by 20%+ of expected
    r = next(r for r in body["hurt"] if r["page"].endswith("/hurt"))
    assert r["expected_clicks"] == 140


def test_unknown_update(client, prop, feed):
    assert client.get(LIST.format(prop.id) + "/nope").status_code == 404


def test_report_download(client, seeded, feed, keyword_data):
    get_list(client, seeded)
    resp = client.get(LIST.format(seeded.id) + "/core1/report", params={"window": 28})
    assert resp.status_code == 200, resp.text
    assert resp.headers["content-type"].startswith("text/markdown")
    assert 'filename="core1-example.com-28d.md"' in resp.headers["content-disposition"]
    md = resp.text
    assert md.startswith("# ") and "impact on example.com" in md
    assert "## Pages hurt — what to fix" in md and f"### 1. {SITE}/" in md
    assert "**What to do:**" in md and "- [ ] " in md  # action + checklist
    assert "| hurt topic | 280 → 112 |" in md  # the keyword the page lost
    assert "## Pages that gained" in md


def test_report_unknown_update(client, prop, feed):
    assert client.get(LIST.format(prop.id) + "/nope/report").status_code == 404
