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
  type Property,
  type UpdateImpact,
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
  if (!data) return <p className="text-sm text-muted">Comparing pages…</p>;
  const { update: u, definitions: d } = data;

  return (
    <div className={`space-y-6 ${doneKey !== key ? "opacity-60" : ""}`}>
      <Card className="space-y-2 p-4 text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-medium">{u.name}</h2>
          <a href={u.url} target="_blank" rel="noreferrer" className="text-xs text-accent hover:underline">
            Google&apos;s announcement ↗
          </a>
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
        <p className="text-xs text-muted">
          Hurt = clicks {Math.round(d.click_change * 100)}%+ below what the site-wide change predicts and position{" "}
          {d.position_change}+ places worse (or gone from search), from {d.min_clicks}+ clicks before. Gained = the
          same the other way. Shopping <code>?</code> URLs left out. Other causes (site changes, stock, seasonality)
          can look the same — check the page.
        </p>
      </Card>

      <ImpactTable
        title={`Pages hurt after this update · ${data.hurt.length}`}
        empty="No page lost clicks beyond the site-wide change with a worse position."
        rows={data.hurt}
        propertyId={propertyId}
      />
      <ImpactTable
        title={`Pages that gained · ${data.gained.length}`}
        empty="No page gained clicks beyond the site-wide change with a better position."
        rows={data.gained}
        propertyId={propertyId}
      />
    </div>
  );
}

function ImpactTable({
  title,
  empty,
  rows,
  propertyId,
}: {
  title: string;
  empty: string;
  rows: ImpactPage[];
  propertyId: number;
}) {
  return (
    <Card className="overflow-hidden">
      <h2 className="px-4 pt-4 pb-3 text-sm font-medium">{title}</h2>
      {rows.length === 0 ? (
        <p className="px-4 pb-6 text-sm text-muted">{empty}</p>
      ) : (
        <div className="max-h-[560px] overflow-auto">
          <table className="w-full table-fixed text-sm">
            <thead className="sticky top-0 bg-surface text-xs text-muted">
              <tr className="border-y border-border">
                <th className="px-4 py-2 text-left font-normal">Page</th>
                <th className="w-20 px-2 py-2 text-right font-normal">Before</th>
                <th className="w-20 px-2 py-2 text-right font-normal">After</th>
                <th className="w-24 px-2 py-2 text-right font-normal" title="Clicks after vs what the site-wide change predicts">
                  vs expected
                </th>
                <th className="hidden w-32 px-4 py-2 text-right font-normal sm:table-cell">Position</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {rows.map((r) => (
                <tr key={r.page} className="border-b border-border last:border-0">
                  <td className="max-w-0 px-4 py-2">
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
                    <span className="mt-0.5 inline-block rounded border border-border px-1.5 py-0.5 text-[11px] text-muted">
                      {TYPE_LABEL[r.type]}
                    </span>
                  </td>
                  <td className="px-2 py-2 text-right">{fmt.int(r.before_clicks)}</td>
                  <td className="px-2 py-2 text-right">
                    {fmt.int(r.after_clicks)}
                    {r.change != null && <div className={`text-xs ${tone(r.change)}`}>{pct(r.change)}</div>}
                  </td>
                  <td className={`px-2 py-2 text-right ${tone(r.vs_expected)}`}>
                    {r.vs_expected > 0 ? "+" : r.vs_expected < 0 ? "−" : ""}
                    {fmt.int(Math.abs(r.vs_expected))}
                  </td>
                  <td className="hidden px-4 py-2 text-right sm:table-cell">
                    {r.before_position != null ? fmt.pos(r.before_position) : "—"} →{" "}
                    {r.after_position != null ? (
                      fmt.pos(r.after_position)
                    ) : (
                      <span className="text-negative">gone</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
