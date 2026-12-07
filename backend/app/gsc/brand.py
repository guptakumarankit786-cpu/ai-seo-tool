"""Brand vs non-brand query classification.

A query is "brand" if, after lower-casing and removing spaces/punctuation, it contains any of
the property's brand terms (normalised the same way). So the term "acme co" matches
"acmeco", "Acme-Co shoes" and "acme co store".
"""

import re
from datetime import timedelta
from urllib.parse import urlsplit

from sqlalchemy import ColumnElement, false, func, or_, select
from sqlalchemy.orm import Session

from app.models import GscQueryMetric

MAX_TERMS = 50
MAX_TERM_LENGTH = 100

# Hosting/marketing words that make poor brand terms on their own.
_GENERIC_LABELS = {"www", "shop", "store", "blog", "m", "app", "en", "in"}
# Second-level parts of country suffixes such as .co.uk, .com.ng, .org.au.
_SECOND_LEVEL = {"co", "com", "org", "net", "gov", "ac", "edu", "ltd", "gen", "firm", "nic"}


def normalize(text: str) -> str:
    """Lower-case and strip whitespace/punctuation — mirrors gsc_query_metrics.query_norm."""
    return re.sub(r"[\s\W_]+", "", text.lower())


def clean_terms(terms: list[str]) -> list[str]:
    """Trim, drop blanks/duplicates (by normalised form), cap count and length."""
    seen: set[str] = set()
    out: list[str] = []
    for term in terms:
        term = term.strip()[:MAX_TERM_LENGTH]
        key = normalize(term)
        if key and key not in seen:
            seen.add(key)
            out.append(term)
    return out[:MAX_TERMS]


def suggest_terms(site_url: str) -> list[str]:
    """Best-guess brand term from the domain, e.g. 'sc-domain:my-brand.co.in' -> ['my-brand']."""
    if site_url.startswith("sc-domain:"):
        host = site_url.removeprefix("sc-domain:")
    else:
        host = urlsplit(site_url).hostname or ""
    labels = [label for label in host.lower().split(".") if label and label not in _GENERIC_LABELS]
    if len(labels) < 2:
        return labels[:1]
    # The registrable name is the label before the public suffix: "brand" in brand.co.in,
    # shop.brand.com and country.brand.com (not the subdomain).
    suffix = 2 if len(labels) >= 3 and labels[-2] in _SECOND_LEVEL else 1
    return [labels[-suffix - 1]]


def brand_condition(norm_column, terms: list[str]) -> ColumnElement[bool]:
    """SQL condition: an already-normalised query column (query_norm) matches any brand term."""
    keys = [normalize(t) for t in terms if normalize(t)]
    if not keys:
        return false()
    return or_(*(norm_column.contains(key, autoescape=True) for key in keys))


def default_terms(prop) -> list[str]:
    """Learned from search data (after a sync), else the domain-based guess."""
    return prop.brand_suggested or suggest_terms(prop.site_url)


def effective_terms(prop) -> list[str]:
    """Saved terms, or the default when the user hasn't set any yet."""
    return prop.brand_terms if prop.brand_terms is not None else default_terms(prop)


def is_brand(query: str, terms: list[str]) -> bool:
    norm = normalize(query)
    return any(key in norm for key in (normalize(t) for t in terms) if key)


# --- Learning brand terms from search data ---------------------------------------------------

LEARN_DAYS = 90
LEARN_QUERIES = 2000  # most-clicked searches looked at
MIN_SHORT = 4  # shortest name accepted ("zorb", "bolt"); "dev" or "pro" would match too much
SUGGEST_LIMIT = 20
# Common first words that are never a brand on their own.
_STOP = {"the", "and", "for", "with", "how", "what", "why", "which", "best", "buy", "near", "online", "price",
         "top", "where", "when", "who", "can", "does", "is", "are", "www", "http", "https", "site:"}


def _cores(site_url: str) -> list[str]:
    """Normalised domain name, plus it without a leading "the" ("theacme" -> "acme")."""
    core = normalize("".join(suggest_terms(site_url)))
    out = [core] if core else []
    if core.startswith("the") and len(core) - 3 >= MIN_SHORT:
        out.append(core[3:])
    return out


def _starts(query: str) -> list[tuple[str, str]]:
    """(text, normalised) of a search's first word and first two words."""
    words = query.lower().split()
    return [(" ".join(words[:n]), normalize(" ".join(words[:n]))) for n in (1, 2) if len(words) >= n]


def top_queries(db: Session, property_id: int) -> list[tuple[str, int]]:
    """The most-clicked searches of the last LEARN_DAYS stored days: (query, clicks)."""
    end = db.scalar(select(func.max(GscQueryMetric.date)).where(GscQueryMetric.property_id == property_id))
    if end is None:
        return []
    clicks = func.sum(GscQueryMetric.clicks)
    rows = db.execute(
        select(GscQueryMetric.query, clicks)
        .where(GscQueryMetric.property_id == property_id, GscQueryMetric.date > end - timedelta(days=LEARN_DAYS))
        .group_by(GscQueryMetric.query)
        .order_by(clicks.desc(), func.sum(GscQueryMetric.impressions).desc())
        .limit(LEARN_QUERIES)
    ).all()
    return [(q, int(c or 0)) for q, c in rows]


def short_name(site_url: str, queries: list[tuple[str, int]]) -> str | None:
    """The shorter name people search for when the domain is longer: "acme" for theacme.com,
    "zorb" for zorbtravel.com. A start of the domain name counts only when searches use it
    without the rest of the name ("zorb luggage", "acme pads"): "home style" searches don't
    make "home" the brand of homestyle.com."""
    total = sum(c for _, c in queries)
    best: str | None = None
    for core in _cores(site_url):
        evidence: dict[str, int] = {}
        for query, clicks in queries:
            if normalize(query).startswith(core):
                continue
            for _, key in _starts(query):
                if MIN_SHORT <= len(key) < len(core) and core.startswith(key):
                    evidence[key] = evidence.get(key, 0) + clicks
                    break
        for key, clicks in evidence.items():
            if clicks >= max(10, total * 0.01) and (best is None or len(key) < len(best)):
                best = key
    return best


def learned_terms(site_url: str, queries: list[tuple[str, int]]) -> list[str]:
    """Default brand terms: the short name people search for, else the domain name (without "the")."""
    short = short_name(site_url, queries)
    return [short] if short else _cores(site_url)[-1:]  # a shorter term matches everything the long one does


def refresh_learned(db: Session, prop) -> None:
    """Re-learn the default brand terms from the newest search data. Caller commits."""
    prop.brand_suggested = learned_terms(prop.site_url, top_queries(db, prop.id)) or None


def _distance(a: str, b: str, limit: int) -> int:
    """Levenshtein distance; anything over `limit` comes back as limit + 1."""
    if abs(len(a) - len(b)) > limit:
        return limit + 1
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        if min(cur) > limit:
            return limit + 1
        prev = cur
    return min(prev[-1], limit + 1)


def _misspelt(key: str, names: list[str]) -> bool:
    for name in names:
        if len(name) < 5:
            continue  # one letter off a 4-letter name is mostly other words ("bolt" -> bold, boat)
        limit = 1 if len(name) < 8 else 2
        if len(key) >= MIN_SHORT and key != name and _distance(key, name, limit) <= limit:
            return True
    return False


def suggestions(site_url: str, terms: list[str], queries: list[tuple[str, int]]) -> list[dict]:
    """Searches that may be the brand but aren't matched by `terms`, for the user to pick from:
    - short: the shorter name people search for ("acme" for theacme.com),
    - misspelling: within 1-2 letters of the brand ("acmee", "zrob", also real words),
    - word: the most-clicked first words of non-brand searches — sub-brands and product lines
      ("glide", "nova"), the brand in another script — next to plenty of generic words.
    """
    keys = [k for k in (normalize(t) for t in terms) if k]
    names = list(dict.fromkeys(_cores(site_url) + keys))
    non_brand = [(q, c) for q, c in queries if not any(k in normalize(q) for k in keys)]
    found: dict[str, dict] = {}

    def add(text: str, kind: str, clicks: int, example: str) -> None:
        hit = found.setdefault(normalize(text), {"term": text, "kind": kind, "clicks": 0, "example": example})
        hit["clicks"] += clicks

    short = short_name(site_url, queries)
    if short and not any(k in short for k in keys):
        for q, c in non_brand:
            if normalize(q).startswith(short):
                add(short, "short", c, q)
    for q, c in non_brand:
        for text, key in _starts(q):
            if key not in found and short and key.startswith(short):
                break  # already covered by the short name
            if _misspelt(key, names):
                add(text, "misspelling", c, q)
                break
    words: dict[str, dict] = {}
    for q, c in non_brand:
        first = q.lower().split()[0] if q.strip() else ""
        key = normalize(first)
        if len(key) >= 3 and first not in _STOP and not any(f in key or key in f for f in found):
            w = words.setdefault(key, {"term": first, "kind": "word", "clicks": 0, "example": q})
            w["clicks"] += c
    ranked = sorted((s for s in found.values() if s["clicks"] > 0), key=lambda s: -s["clicks"])
    ranked += sorted((w for w in words.values() if w["clicks"] > 0), key=lambda s: -s["clicks"])
    return ranked[:SUGGEST_LIMIT]
