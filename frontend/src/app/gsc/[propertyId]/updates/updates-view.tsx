"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { ClientToolbar } from "@/components/client-toolbar";
import { PropertyTabs } from "@/components/property-tabs";
import { Badge, Banner, Card } from "@/components/ui";
import {
  api,
  fmt,
  propertyLabel,
  type GoogleUpdate,
  type GoogleUpdates,
  type ImpactPage,
  type LossCause,
  type Property,
  type UpdateImpact,
  type UpdateKeywords,
  type UpdateWindow,
} from "@/lib/api";
import { TYPE_LABEL } from "../pages/pages-view";

const pct = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(0)}%`;
const day = (iso: string) => fmt.date(iso.slice(0, 10));
const tone = (x: number | null) => (x == null || x === 0 ? "text-muted" : x > 0 ? "text-positive" : "text-negative");

function rollout(u: GoogleUpdate) {
  return u.end ? `${day(u.begin)} – ${day(u.end)}` : `Rolling out since ${day(u.begin)}`;
}

function notReady(u: GoogleUpdate, dataEnd: string | null) {
  if (u.status === "no_history") return "Before the stored data — sync 16 months to cover it";
  return `Too early — needs data up to ${fmt.date(u.ready_on)}${dataEnd ? ` (stored up to ${fmt.date(dataEnd)})` : ""}`;
}

export function UpdatesView({ params }: { params: Promise<{ propertyId: string }> }) {
  const id = Number(use(params).propertyId);
  const [property, setProperty] = useState<Property | null>(null);
  const [window, setWindow] = useState<UpdateWindow>(28);
  const [list, setList] = useState<GoogleUpdates | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.property(id).then(setProperty).catch((e: Error) => setError(e.message));
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    api
      .googleUpdates(id, window)
      .then((res) => {
        if (cancelled) return;
        setList(res);
        setError(null);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [id, window]);

  if (!property) return error ? <Banner tone="error">{error}</Banner> : <p className="text-sm text-muted">Loading…</p>;
  const { name, kind } = propertyLabel(property.site_url);
  // Until one is picked, show the newest update that can be judged.
  const selected = picked ?? list?.updates.find((u) => u.status === "ready")?.id ?? null;

  return (
    <div className="space-y-6">
      <header className="min-w-0">
        <Link href="/integrations" className="text-xs text-muted hover:text-foreground">
          ← Integrations
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{name}</h1>
          <Badge>{kind}</Badge>
        </div>
        <p className="mt-1 text-sm text-muted">
          Google&apos;s core and spam updates, and the pages that lost or gained clicks after each one
        </p>
      </header>

      <ClientToolbar propertyId={id} />
      <PropertyTabs propertyId={id} active="updates" />

      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Days compared" className="inline-flex rounded-lg border border-border p-0.5 text-sm">
          {([28, 14] as const).map((w) => (
            <button
              key={w}
              role="tab"
              aria-selected={window === w}
              onClick={() => setWindow(w)}
              className={`rounded-md px-3 py-1 ${window === w ? "bg-accent-soft text-accent" : "text-muted hover:text-foreground"}`}
            >
              {w} days before vs after
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">Uses each update&apos;s own dates, not the period above.</p>
      </div>

      {error && <Banner tone="error">{error}</Banner>}
      {list?.feed_error && <p className="text-sm text-warning">{list.feed_error}</p>}
      {!list && !error && <p className="text-sm text-muted">Reading Google&apos;s update list…</p>}

      {list && (
        <Card className="overflow-hidden">
          <h2 className="px-4 pt-4 pb-3 text-sm font-medium">Google updates · this site&apos;s clicks before → after</h2>
          {list.updates.length === 0 ? (
            <p className="px-4 pb-6 text-sm text-muted">No core or spam updates found.</p>
          ) : (
            <ul className="border-t border-border">
              {list.updates.map((u) => (
                <li key={u.id} className="border-b border-border last:border-0">
                  <button
                    onClick={() => setPicked(u.id)}
                    disabled={u.status !== "ready"}
                    aria-pressed={selected === u.id}
                    className={`grid w-full gap-1 px-4 py-2.5 text-left text-sm md:grid-cols-[minmax(0,1fr)_14rem_9rem] md:items-center md:gap-4 ${
                      selected === u.id ? "bg-accent-soft" : u.status === "ready" ? "hover:bg-background" : ""
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="font-medium">{u.name}</span>{" "}
                      <span
                        className={`ml-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${
                          u.kind === "core" ? "bg-accent-soft text-accent" : "bg-warning/15 text-warning"
                        }`}
                      >
                        {u.kind === "core" ? "Core" : "Spam"}
                      </span>
                      <span className="block text-xs text-muted">{rollout(u)}</span>
                    </span>
                    {u.site ? (
                      <>
                        <span className="tabular-nums">
                          {fmt.int(u.site.before_clicks)} → {fmt.int(u.site.after_clicks)} clicks{" "}
                          {u.site.change != null && <span className={tone(u.site.change)}>{pct(u.site.change)}</span>}
                        </span>
                        <span className="text-xs tabular-nums text-muted">
                          pos {u.site.before_position != null ? fmt.pos(u.site.before_position) : "—"} →{" "}
                          {u.site.after_position != null ? fmt.pos(u.site.after_position) : "—"}
                        </span>
                      </>
                    ) : (
                      <span className="text-xs text-muted md:col-span-2">{notReady(u, list.data_end)}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {selected && <Impact propertyId={id} updateId={selected} window={window} />}
    </div>
  );
}

const CAUSE: Record<LossCause, { label: string; style: string }> = {
  ranking: { label: "Lost rankings", style: "bg-negative/15 text-negative" },
  gone: { label: "Gone from search", style: "bg-negative/15 text-negative" },
  ctr: { label: "Lower CTR", style: "bg-warning/15 text-warning" },
  demand: { label: "Fewer searches", style: "border border-border text-muted" },
};

const LOST_LABEL: Record<LossCause, string> = {
  ranking: "rankings",
  gone: "searches it no longer shows for",
  ctr: "lower CTR",
  demand: "fewer searches",
};

const TAG: Record<string, { label: string; style: string }> = {
  ...CAUSE,
  gone: { label: "No longer shown", style: "bg-negative/15 text-negative" },
  up: { label: "Up", style: "bg-positive/15 text-positive" },
  new: { label: "New", style: "bg-positive/15 text-positive" },
  steady: { label: "Same", style: "border border-border text-muted" },
};

const pos = (p: number | null) => (p != null ? fmt.pos(p) : "—");

function Impact({ propertyId, updateId, window }: { propertyId: number; updateId: string; window: UpdateWindow }) {
  const [data, setData] = useState<UpdateImpact | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = `${updateId}:${window}`;
  const [doneKey, setDoneKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .updateImpact(propertyId, updateId, window)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError(null);
      })
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setDoneKey(`${updateId}:${window}`));
    return () => {
      cancelled = true;
    };
  }, [propertyId, updateId, window]);

  if (error) return <Banner tone="error">{error}</Banner>;
  if (!data || (doneKey !== key && data.update.id !== updateId))
    return (
      <p className="text-sm text-muted">
        Comparing pages and their keywords… the first time an update is opened this reads Google&apos;s keyword data
        (up to ~30 s on large sites).
      </p>
    );
  const { update: u, definitions: d } = data;
  const counts = (["ranking", "gone", "ctr"] as const).map((c) => [c, data.hurt.filter((r) => r.cause === c).length] as const);

  return (
    <div className={`space-y-6 ${doneKey !== key ? "opacity-60" : ""}`}>
      <Card className="space-y-2 p-4 text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-medium">{u.name}</h2>
          <div className="flex items-center gap-3">
            <a href={u.url} target="_blank" rel="noreferrer" className="text-xs text-accent hover:underline">
              Google&apos;s announcement ↗
            </a>
            {u.site && (
              <a
                href={api.updateReportUrl(propertyId, updateId, window)}
                className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium hover:bg-accent-soft"
                title="Pages hurt with cause, what to do, checklist and lost keywords — a Markdown file to share or give to Claude"
              >
                Download report ↓
              </a>
            )}
          </div>
        </div>
        {u.note && <p className="text-muted">{u.note.replace(/<(https?:[^>]+)>/g, "($1)")}</p>}
        <p>
          Compared {fmt.date(u.before_start)} – {fmt.date(u.before_end)} (before) with {fmt.date(u.after_start)} –{" "}
          {fmt.date(u.after_end)} ({u.end ? "after the rollout" : "rollout so far"}
          {u.after_days < data.window ? `, ${u.after_days} days stored — scaled to ${data.window}` : ""}).
          {u.site && u.site.change != null && (
            <>
              {" "}
              The whole site went <span className={tone(u.site.change)}>{pct(u.site.change)}</span> in clicks.
            </>
          )}
        </p>
        {u.overlaps.length > 0 && (
          <p className="text-warning">
            {u.overlaps.join(" and ")} rolled out in the same weeks, so its effect is mixed in.
          </p>
        )}
        {data.hurt.length > 0 && (
          <p>
            <span className="font-medium">{data.hurt.length} pages to fix:</span>{" "}
            {counts
              .filter(([, n]) => n)
              .map(([c, n]) => `${n} ${CAUSE[c].label.toLowerCase()}`)
              .join(" · ")}
            {data.not_update.length > 0 && ` — plus ${data.not_update.length} that only lost searches (not the update)`}.
          </p>
        )}
        <p className="text-xs text-muted">
          A page is listed when its clicks fell {Math.round(d.click_change * 100)}%+ below what the site-wide change
          predicts, from {d.min_clicks}+ clicks before. Its cause is what most of its lost keyword clicks share: lower
          rankings, fewer clicks at the same rank (CTR), or fewer searches (not the update). Shopping <code>?</code> URLs
          left out. Site changes, stock or seasonality can look the same — check the page.
        </p>
        {data.keywords_error && <p className="text-xs text-warning">{data.keywords_error}</p>}
      </Card>

      <ImpactList
        title={`Pages hurt — what to fix · ${data.hurt.length}`}
        empty="No page lost clicks beyond the site-wide change."
        rows={data.hurt}
        propertyId={propertyId}
        updateId={updateId}
        window={data.window}
      />
      <ImpactList
        title={`Not the update — fewer searches · ${data.not_update.length}`}
        hint="These pages kept their positions; fewer people searched for their keywords (seasonal or less brand interest). Nothing to fix on the page."
        empty="No page lost clicks only because of fewer searches."
        rows={data.not_update}
        propertyId={propertyId}
        updateId={updateId}
        window={data.window}
      />
      <ImpactList
        title={`Pages that gained · ${data.gained.length}`}
        empty="No page gained clicks beyond the site-wide change with a better position."
        rows={data.gained}
        propertyId={propertyId}
        updateId={updateId}
        window={data.window}
        gained
      />
    </div>
  );
}

function ImpactList({
  title,
  hint,
  empty,
  rows,
  propertyId,
  updateId,
  window,
  gained = false,
}: {
  title: string;
  hint?: string;
  empty: string;
  rows: ImpactPage[];
  propertyId: number;
  updateId: string;
  window: UpdateWindow;
  gained?: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Card className="overflow-hidden">
      <div className="px-4 pt-4 pb-3">
        <h2 className="text-sm font-medium">{title}</h2>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </div>
      {rows.length === 0 ? (
        <p className="px-4 pb-6 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="max-h-[720px] overflow-auto border-t border-border">
          {rows.map((r) => {
            const isOpen = open === r.page;
            return (
              <li key={r.page} className="border-b border-border last:border-0">
                <div className="grid gap-2 px-4 py-2.5 text-sm md:grid-cols-[1.25rem_minmax(0,1fr)_9rem_6rem_8rem] md:items-center md:gap-3">
                  <button
                    onClick={() => setOpen(isOpen ? null : r.page)}
                    aria-expanded={isOpen}
                    aria-label={isOpen ? "Hide details" : "Show what happened and what to do"}
                    className="hidden text-muted hover:text-foreground md:block"
                  >
                    {isOpen ? "▾" : "▸"}
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Link
                        href={`/gsc/${propertyId}/pages/detail?${new URLSearchParams({ url: r.page, days: "90" })}`}
                        className="truncate hover:text-accent hover:underline"
                        title={`${r.page} — open page details`}
                      >
                        {r.page.replace(/^https?:\/\/[^/]+/, "") || "/"}
                      </Link>
                      <a
                        href={r.page}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 text-xs text-muted hover:text-foreground"
                        aria-label="Open the live page in a new tab"
                      >
                        ↗
                      </a>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="rounded border border-border px-1.5 py-0.5 text-[11px] text-muted">
                        {TYPE_LABEL[r.type]}
                      </span>
                      {!gained && (
                        <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${CAUSE[r.cause].style}`}>
                          {CAUSE[r.cause].label}
                        </span>
                      )}
                      <button
                        onClick={() => setOpen(isOpen ? null : r.page)}
                        className="text-xs text-accent hover:underline"
                        aria-expanded={isOpen}
                      >
                        {isOpen ? "Hide" : gained ? "Keywords" : "What to do"}
                      </button>
                    </div>
                  </div>
                  <div className="tabular-nums md:text-right">
                    {fmt.int(r.before_clicks)} → {fmt.int(r.after_clicks)} clicks
                    {r.change != null && <span className={`ml-1 text-xs ${tone(r.change)}`}>{pct(r.change)}</span>}
                  </div>
                  <div className={`text-xs tabular-nums md:text-right ${tone(r.vs_expected)}`} title="Clicks after vs what the site-wide change predicts">
                    {r.vs_expected > 0 ? "+" : r.vs_expected < 0 ? "−" : ""}
                    {fmt.int(Math.abs(r.vs_expected))} vs expected
                  </div>
                  <div className="text-xs tabular-nums text-muted md:text-right">
                    pos {pos(r.before_position)} →{" "}
                    {r.after_position != null ? fmt.pos(r.after_position) : <span className="text-negative">gone</span>}
                  </div>
                </div>
                {isOpen && (
                  <PageFix row={r} propertyId={propertyId} updateId={updateId} window={window} gained={gained} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function PageFix({
  row,
  propertyId,
  updateId,
  window,
  gained,
}: {
  row: ImpactPage;
  propertyId: number;
  updateId: string;
  window: UpdateWindow;
  gained: boolean;
}) {
  const [kw, setKw] = useState<UpdateKeywords | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (row.cause === "gone" && !gained) return; // no keywords after: the advice says what to check
    let cancelled = false;
    api
      .updateKeywords(propertyId, updateId, window, row.page)
      .then((res) => !cancelled && setKw(res))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [propertyId, updateId, window, row.page, row.cause, gained]);

  const lost = row.lost_by;
  const lostTotal = lost ? Object.values(lost).reduce((a, b) => a + b, 0) : 0;
  return (
    <div className="space-y-3 bg-background px-4 py-3 text-sm md:pl-12">
      {row.advice && (
        <div className="space-y-1.5">
          <p className="text-muted">{row.advice.summary}</p>
          <p>
            <span className="font-medium">What to do: </span>
            {row.advice.action}
          </p>
          {row.advice.checklist.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-5 text-muted">
              {row.advice.checklist.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {row.cause === "gone" && !gained && (
        <p className="text-xs text-muted">
          {row.inspection
            ? `Last URL inspection: ${row.inspection.coverage_state ?? row.inspection.verdict ?? "no result"}${
                row.inspection.inspected_at ? ` (${fmt.date(row.inspection.inspected_at.slice(0, 10))})` : ""
              }. Re-inspect on the Indexing tab to see its status now.`
            : "Not inspected yet — run Inspect pages on the Indexing tab to see why Google dropped it."}
        </p>
      )}
      {lost && lostTotal > 0 && (
        <p className="text-xs text-muted">
          Clicks lost on its keywords:{" "}
          {(["ranking", "gone", "ctr", "demand"] as const)
            .filter((c) => lost[c])
            .map((c) => `${fmt.int(lost[c])} to ${LOST_LABEL[c]}`)
            .join(" · ")}
          . The rest came from searches Google hides.
        </p>
      )}
      {error && <Banner tone="error">{error}</Banner>}
      {kw?.error && <p className="text-xs text-warning">{kw.error}</p>}
      {!kw && !error && !(row.cause === "gone" && !gained) && <p className="text-xs text-muted">Reading keywords…</p>}
      {kw && !kw.error && (
        <div>
          <h3 className="mb-1 text-xs font-medium text-muted">
            Keywords that changed most ({Math.min(kw.items.length, kw.total)} of {fmt.int(kw.total)})
          </h3>
          <div className="max-h-80 overflow-auto rounded-lg border border-border bg-surface">
            <table className="w-full table-fixed text-xs">
              <thead className="sticky top-0 bg-surface text-muted">
                <tr className="border-b border-border">
                  <th className="px-3 py-1.5 text-left font-normal">Keyword</th>
                  <th className="hidden w-28 px-2 py-1.5 text-left font-normal sm:table-cell">Why</th>
                  <th className="w-24 px-2 py-1.5 text-right font-normal">Clicks</th>
                  <th className="hidden w-28 px-2 py-1.5 text-right font-normal md:table-cell">Impressions</th>
                  <th className="w-24 px-3 py-1.5 text-right font-normal">Position</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {kw.items.map((k) => (
                  <tr key={k.query} className="border-b border-border last:border-0">
                    <td className="truncate px-3 py-1.5" title={k.query}>
                      {k.query}
                    </td>
                    <td className="hidden px-2 py-1.5 sm:table-cell">
                      <span className={`rounded px-1.5 py-0.5 text-[11px] ${TAG[k.tag].style}`}>{TAG[k.tag].label}</span>
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      {fmt.int(k.before_clicks)} → {fmt.int(k.after_clicks)}
                    </td>
                    <td className="hidden px-2 py-1.5 text-right text-muted md:table-cell">
                      {fmt.int(k.before_impressions)} → {fmt.int(k.after_impressions)}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      {pos(k.before_position)} → {pos(k.after_position)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-1 text-[11px] text-muted">
            Search these keywords on Google to see which pages now rank above this one.
          </p>
        </div>
      )}
    </div>
  );
}
