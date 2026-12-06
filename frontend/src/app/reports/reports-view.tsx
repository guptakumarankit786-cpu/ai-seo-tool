"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { change } from "@/components/ga4-ui";
import { Banner, Button, Card } from "@/components/ui";
import { api, fmt, type MonthlyReport, type ReportClient } from "@/lib/api";
import { monthName } from "./month";

const STEADY = 0.05; // a client within ±5% of last month's clicks is steady

function Delta({ now, before }: { now: number | undefined; before: number | null | undefined }) {
  const d = now == null ? null : change(now, before);
  if (!d) return <span className="text-muted">—</span>;
  return <span className={d.up ? "text-positive" : "text-negative"}>{d.text}</span>;
}

function trend(c: ReportClient): "up" | "down" | "steady" | null {
  if (!c.search || !c.search_prev || !c.search_prev.clicks) return null;
  const x = c.search.clicks / c.search_prev.clicks - 1;
  return x >= STEADY ? "up" : x <= -STEADY ? "down" : "steady";
}

export function ReportsView() {
  const [month, setMonth] = useState<string | undefined>();
  const [data, setData] = useState<MonthlyReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [doneKey, setDoneKey] = useState<string | null>(null);
  const key = month ?? "";
  const loading = doneKey !== key;

  useEffect(() => {
    let cancelled = false;
    api
      .monthlyReport(month)
      .then((d) => {
        if (!cancelled) {
          setData(d);
          setError(null);
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setDoneKey(month ?? ""));
    return () => {
      cancelled = true;
    };
  }, [month]);

  function downloadPdf() {
    if (!data) return;
    const title = document.title;
    document.title = `SEO report ${monthName(data.month)}`; // the PDF's default file name
    window.print();
    document.title = title;
  }

  const clients = data?.clients ?? [];
  const trends = clients.map(trend);
  const both = clients.filter((c) => c.search && c.search_prev);
  const clicks = both.reduce((s, c) => s + c.search!.clicks, 0);
  const prevClicks = both.reduce((s, c) => s + c.search_prev!.clicks, 0);
  const prevName = data ? monthName(data.prev_start, "short") : "";
  const yearName = data ? monthName(data.year_start, "short") : "";

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Monthly report{data && ` · ${monthName(data.month)}`}
          </h1>
          <p className="mt-1 text-sm text-muted">
            Every client with Search Console data
            {data && ` — ${monthName(data.month)} compared with ${monthName(data.prev_start)} and ${monthName(data.year_start)}`}.
            GA4 is organic only (search, Shopping listings, video — not social).
            {loading && data && <span className="ml-2">Updating…</span>}
          </p>
        </div>
        {data && (
          <div className="flex items-center gap-2 print:hidden">
            <select
              aria-label="Month"
              value={data.month.slice(0, 7)}
              onChange={(e) => setMonth(e.target.value)}
              className="rounded-md border border-border bg-surface px-2 py-1.5 text-sm"
            >
              {data.months.map((m) => (
                <option key={m} value={m.slice(0, 7)}>
                  {monthName(m)}
                </option>
              ))}
            </select>
            <Button onClick={downloadPdf}>Download PDF</Button>
          </div>
        )}
      </header>

      {error && <Banner tone="error">{error}</Banner>}
      {loading && !data && <p className="text-sm text-muted">Reading Search Console and GA4 for every client…</p>}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Card className="p-4">
              <p className="text-xs text-muted">Clients</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{clients.length}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-muted">Clicks, all clients</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{fmt.int(clicks)}</p>
              <p className="mt-1 text-xs tabular-nums">
                <Delta now={clicks} before={prevClicks} /> <span className="text-muted">vs {prevName}</span>
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-muted">Growing</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-positive">
                {trends.filter((t) => t === "up").length}
              </p>
              <p className="mt-1 text-xs text-muted">clicks +5% or more vs {prevName}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-muted">Declining</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-negative">
                {trends.filter((t) => t === "down").length}
              </p>
              <p className="mt-1 text-xs text-muted">clicks −5% or more vs {prevName}</p>
            </Card>
          </div>

          <Card className="overflow-x-auto print:overflow-visible">
            <table className="w-full text-sm tabular-nums print:text-[10px]">
              <thead className="text-xs text-muted">
                <tr className="border-b border-border">
                  <th rowSpan={2} className="px-3 py-2 text-left font-medium">
                    Client
                  </th>
                  <th colSpan={5} className="border-l border-border px-3 pt-2 text-left font-medium text-foreground">
                    Search Console
                  </th>
                  <th colSpan={5} className="border-l border-border px-3 pt-2 text-left font-medium text-foreground">
                    GA4 organic
                  </th>
                </tr>
                <tr className="border-b border-border">
                  <th className="border-l border-border px-3 py-2 text-right font-medium">Clicks</th>
                  <th className="px-2 py-2 text-right font-medium">vs {prevName}</th>
                  <th className="px-2 py-2 text-right font-medium">vs {yearName}</th>
                  <th className="px-2 py-2 text-right font-medium">CTR</th>
                  <th className="px-2 py-2 text-right font-medium">Pos.</th>
                  <th className="border-l border-border px-3 py-2 text-right font-medium">Sessions</th>
                  <th className="px-2 py-2 text-right font-medium">vs {prevName}</th>
                  <th className="px-2 py-2 text-right font-medium">Orders</th>
                  <th className="px-2 py-2 text-right font-medium">Revenue</th>
                  <th className="px-2 py-2 text-right font-medium">vs {prevName}</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((c) => {
                  const untracked = c.ga4 && c.ga4.orders > 0 && c.ga4.revenue === 0;
                  return (
                    <tr key={c.property_id} className="border-b border-border last:border-0 break-inside-avoid">
                      <td className="max-w-56 px-3 py-2">
                        <Link
                          href={`/reports/${c.property_id}?month=${data.month.slice(0, 7)}`}
                          className="font-medium hover:text-accent"
                          title="Open this client's report"
                        >
                          {c.host}
                        </Link>
                        {!c.complete && (
                          <span className="ml-2 rounded bg-warning/15 px-1.5 py-0.5 text-[11px] text-warning">
                            data to {fmt.date(c.data_end)}
                          </span>
                        )}
                      </td>
                      <td className="border-l border-border px-3 py-2 text-right">
                        {c.search ? fmt.int(c.search.clicks) : "—"}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <Delta now={c.search?.clicks} before={c.search_prev?.clicks} />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <Delta now={c.search?.clicks} before={c.search_year?.clicks} />
                      </td>
                      <td className="px-2 py-2 text-right">{c.search ? fmt.pct(c.search.ctr) : "—"}</td>
                      <td className="px-2 py-2 text-right">
                        {c.search?.position != null ? fmt.pos(c.search.position) : "—"}
                      </td>
                      {c.ga4 ? (
                        <>
                          <td className="border-l border-border px-3 py-2 text-right">{fmt.int(c.ga4.sessions)}</td>
                          <td className="px-2 py-2 text-right">
                            <Delta now={c.ga4.sessions} before={c.ga4_prev?.sessions} />
                          </td>
                          <td className="px-2 py-2 text-right">{fmt.int(c.ga4.orders)}</td>
                          <td className="px-2 py-2 text-right">
                            {untracked ? <span className="text-muted">Not tracked</span> : fmt.money(c.ga4.revenue, c.currency)}
                          </td>
                          <td className="px-2 py-2 text-right">
                            {untracked ? (
                              <span className="text-muted">—</span>
                            ) : (
                              <Delta now={c.ga4.revenue} before={c.ga4_prev?.revenue} />
                            )}
                          </td>
                        </>
                      ) : (
                        <td colSpan={5} className="border-l border-border px-3 py-2 text-xs text-muted">
                          {c.ga4_error ?? "No GA4 property linked"}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
          <p className="text-xs text-muted">
            Search Console numbers are the sum of Google&apos;s daily totals; a change shows only when that whole month is
            stored. GA4 revenue is in each property&apos;s own currency. &quot;Not tracked&quot; = GA4 counts orders but no order
            value.
          </p>
        </>
      )}
    </>
  );
}
