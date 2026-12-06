"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { use, useEffect, useState } from "react";
import { change } from "@/components/ga4-ui";
import { Banner, Button, Card } from "@/components/ui";
import {
  api,
  fmt,
  propertyLabel,
  type DimensionRow,
  type Ga4Overview,
  type Property,
  type Segments,
  type Summary,
} from "@/lib/api";
import { TrafficChart } from "../../gsc/[propertyId]/traffic-chart";
import { lastFullMonth, monthName, monthRange, monthsBack } from "../month";

type Report = {
  month: string;
  search: Summary; // vs last month
  searchYear: Summary; // vs the same month last year
  queries: DimensionRow[];
  pages: DimensionRow[];
  segments: Segments;
  ga4: Ga4Overview | null;
  ga4Year: Ga4Overview | null;
};

function Delta({ now, before, lowerIsBetter = false }: { now: number; before: number | null | undefined; lowerIsBetter?: boolean }) {
  const d = change(now, before);
  if (!d) return <span className="text-muted">—</span>;
  const good = d.text === "+0.0%" || d.up !== lowerIsBetter;
  return <span className={good ? "text-positive" : "text-negative"}>{d.text}</span>;
}

function Metric({
  label,
  value,
  now,
  prev,
  year,
  names,
  lowerIsBetter,
}: {
  label: string;
  value: string;
  now: number;
  prev: number | null | undefined;
  year: number | null | undefined;
  names: [string, string];
  lowerIsBetter?: boolean;
}) {
  return (
    <Card className="p-4 break-inside-avoid">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-xs tabular-nums">
        <Delta now={now} before={prev} lowerIsBetter={lowerIsBetter} /> <span className="text-muted">vs {names[0]}</span>
      </p>
      <p className="text-xs tabular-nums">
        <Delta now={now} before={year} lowerIsBetter={lowerIsBetter} /> <span className="text-muted">vs {names[1]}</span>
      </p>
    </Card>
  );
}

const path = (url: string) => url.replace(/^https?:\/\/[^/]+/, "") || "/";

function TopTable({
  title,
  column,
  rows,
  label,
  names,
}: {
  title: string;
  column: string;
  rows: DimensionRow[];
  label: (r: DimensionRow) => string;
  names: [string, string];
}) {
  return (
    <Card className="overflow-hidden break-inside-avoid">
      <h2 className="px-4 pt-4 pb-3 text-sm font-medium">{title}</h2>
      <table className="w-full table-fixed text-sm tabular-nums print:text-[10px]">
        <thead className="text-xs text-muted">
          <tr className="border-y border-border">
            <th className="px-4 py-2 text-left font-medium">{column}</th>
            <th className="w-20 px-2 py-2 text-right font-medium">Clicks</th>
            <th className="w-24 px-2 py-2 text-right font-medium">vs {names[0]}</th>
            <th className="w-16 px-2 py-2 text-right font-medium">Pos.</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-b border-border last:border-0">
              <td className="truncate px-4 py-2" title={r.key}>
                {label(r)}
              </td>
              <td className="px-2 py-2 text-right">{fmt.int(r.clicks)}</td>
              <td className="px-2 py-2 text-right">
                <Delta now={r.clicks} before={r.prev_clicks} />
              </td>
              <td className="px-2 py-2 text-right">{r.position != null ? fmt.pos(r.position) : "—"}</td>
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={4} className="px-4 py-6 text-center text-muted">
                No data this month.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </Card>
  );
}

export function ClientReportView({ params }: { params: Promise<{ propertyId: string }> }) {
  const id = Number(use(params).propertyId);
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [property, setProperty] = useState<Property | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .property(id)
      .then((p) => !cancelled && setProperty(p))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const newest = property?.data_end ? lastFullMonth(property.data_end) : null;
  const month = search.get("month") ?? newest;

  useEffect(() => {
    if (!property || !month) return;
    let cancelled = false;
    const prev = monthRange(month, 1);
    const year = monthRange(month, 12);
    const linked = property.ga4_property_id != null;
    Promise.all([
      api.summary(id, prev),
      api.summary(id, year),
      api.queries(id, prev, 10),
      api.pages(id, prev, 10),
      api.segments(id, prev),
      linked ? api.ga4Overview(id, prev) : null,
      linked ? api.ga4Overview(id, year) : null,
    ])
      .then(([s, sy, q, pg, seg, g, gy]) => {
        if (cancelled) return;
        setReport({ month, search: s, searchYear: sy, queries: q, pages: pg, segments: seg, ga4: g, ga4Year: gy });
        setError(null);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [id, property, month]);

  function downloadPdf() {
    if (!property || !report) return;
    const title = document.title;
    document.title = `SEO report ${propertyLabel(property.site_url).name} ${monthName(report.month)}`; // PDF file name
    window.print();
    document.title = title;
  }

  if (error) return <Banner tone="error">{error}</Banner>;
  if (!property) return <p className="text-sm text-muted">Loading…</p>;
  if (!newest || !property.data_start)
    return <Banner tone="error">No Search Console data stored for this client yet — sync it first.</Banner>;

  const { name } = propertyLabel(property.site_url);
  const loading = !report || report.month !== month;
  const names: [string, string] = month
    ? [monthName(monthRange(month, 1).compareStart!, "short"), monthName(monthRange(month, 12).compareStart!, "short")]
    : ["", ""];

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/reports" className="text-xs text-muted hover:text-foreground print:hidden">
            ← All clients
          </Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            {name} · SEO report {month && monthName(month)}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {month && `${monthName(month)} compared with ${monthName(monthRange(month, 1).compareStart!)} and ${monthName(monthRange(month, 12).compareStart!)}`}
            . Google Search Console and GA4 organic (search, Shopping listings, video).
            {loading && report && <span className="ml-2">Updating…</span>}
          </p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <select
            aria-label="Month"
            value={month ?? ""}
            onChange={(e) => router.replace(`${pathname}?month=${e.target.value}`)}
            className="rounded-md border border-border bg-surface px-2 py-1.5 text-sm"
          >
            {monthsBack(newest, property.data_start).map((m) => (
              <option key={m} value={m}>
                {monthName(m)}
              </option>
            ))}
          </select>
          <Button onClick={downloadPdf} disabled={loading}>
            Download PDF
          </Button>
        </div>
      </header>

      {!report && <p className="text-sm text-muted">Building the report…</p>}
      {report && <ReportBody report={report} names={names} />}
    </>
  );
}

function ReportBody({ report, names }: { report: Report; names: [string, string] }) {
  const { search: s, searchYear: sy, segments: seg, ga4: g, ga4Year: gy } = report;
  const t = s.totals;
  const untracked = g && g.totals.orders > 0 && g.totals.revenue === 0;

  return (
    <div className="space-y-6 print:space-y-4">
      {/* A client report prints portrait (the all-clients table prints landscape). */}
      <style>{"@media print { @page { size: A4 portrait; margin: 10mm; } }"}</style>
      <section className="space-y-3">
        <h2 className="text-sm font-medium">Google Search</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
          <Metric label="Clicks" value={fmt.int(t.clicks)} now={t.clicks} prev={s.previous_totals?.clicks} year={sy.previous_totals?.clicks} names={names} />
          <Metric
            label="Impressions"
            value={fmt.int(t.impressions)}
            now={t.impressions}
            prev={s.previous_totals?.impressions}
            year={sy.previous_totals?.impressions}
            names={names}
          />
          <Metric label="Avg. CTR" value={fmt.pct(t.ctr)} now={t.ctr} prev={s.previous_totals?.ctr} year={sy.previous_totals?.ctr} names={names} />
          <Metric
            label="Avg. position"
            value={fmt.pos(t.position)}
            now={t.position}
            prev={s.previous_totals?.position}
            year={sy.previous_totals?.position}
            names={names}
            lowerIsBetter
          />
        </div>
        <Card className="p-4 break-inside-avoid">
          <h3 className="mb-3 text-sm font-medium">Clicks and impressions per day</h3>
          <TrafficChart summary={s} compareLabel={`vs ${names[0]}`} />
        </Card>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 break-inside-avoid">
        {(["brand", "non_brand"] as const).map((k) => (
          <Card key={k} className="p-4">
            <p className="text-xs text-muted">{k === "brand" ? "Brand searches" : "Non-brand searches"}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{fmt.int(seg[k].totals.clicks)} clicks</p>
            <p className="mt-1 text-xs tabular-nums">
              <Delta now={seg[k].totals.clicks} before={seg[k].previous?.clicks} />{" "}
              <span className="text-muted">
                vs {names[0]} · {Math.round(seg[k].click_share * 100)}% of keyword clicks
              </span>
            </p>
          </Card>
        ))}
      </section>

      <section className="grid gap-6 lg:grid-cols-2 print:grid-cols-1 print:gap-4">
        <TopTable title="Top keywords" column="Keyword" rows={report.queries} label={(r) => r.key} names={names} />
        <TopTable title="Top pages" column="Page" rows={report.pages} label={(r) => path(r.key)} names={names} />
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium">GA4 organic{g?.ga4_name && <span className="text-muted"> · {g.ga4_name}</span>}</h2>
        {!g ? (
          <p className="text-sm text-muted">No GA4 property linked to this client.</p>
        ) : g.error ? (
          <Banner tone="error">{g.error}</Banner>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
              <Metric label="Sessions" value={fmt.int(g.totals.sessions)} now={g.totals.sessions} prev={g.previous?.sessions} year={gy?.previous?.sessions} names={names} />
              <Metric label="Users" value={fmt.int(g.totals.users)} now={g.totals.users} prev={g.previous?.users} year={gy?.previous?.users} names={names} />
              <Metric label="Orders" value={fmt.int(g.totals.orders)} now={g.totals.orders} prev={g.previous?.orders} year={gy?.previous?.orders} names={names} />
              {untracked ? (
                <Card className="p-4">
                  <p className="text-xs text-muted">Revenue</p>
                  <p className="mt-1 text-2xl font-semibold">Not tracked</p>
                  <p className="mt-1 text-xs text-muted">GA4 counts orders but no order value</p>
                </Card>
              ) : (
                <Metric
                  label="Revenue"
                  value={fmt.money(g.totals.revenue, g.currency)}
                  now={g.totals.revenue}
                  prev={g.previous?.revenue}
                  year={gy?.previous?.revenue}
                  names={names}
                />
              )}
            </div>
            <Card className="overflow-hidden">
              <h3 className="px-4 pt-4 pb-3 text-sm font-medium">Top organic landing pages</h3>
              <table className="w-full table-fixed text-sm tabular-nums print:text-[10px]">
                <thead className="text-xs text-muted">
                  <tr className="border-y border-border">
                    <th className="px-4 py-2 text-left font-medium">Page</th>
                    <th className="w-24 px-2 py-2 text-right font-medium">Sessions</th>
                    <th className="w-20 px-2 py-2 text-right font-medium">Orders</th>
                    <th className="w-28 px-2 py-2 text-right font-medium">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {g.pages.slice(0, 10).map((p) => (
                    <tr key={p.url} className="border-b border-border last:border-0">
                      <td className="truncate px-4 py-2" title={p.url}>
                        {path(p.url)}
                      </td>
                      <td className="px-2 py-2 text-right">{fmt.int(p.sessions)}</td>
                      <td className="px-2 py-2 text-right">{fmt.int(p.orders)}</td>
                      <td className="px-2 py-2 text-right">{untracked ? "—" : fmt.money(p.revenue, g.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </>
        )}
      </section>

      <p className="text-xs text-muted">
        Search numbers are Google Search Console&apos;s, for the calendar month (Pacific time). &quot;—&quot; = that month isn&apos;t
        stored. Brand / non-brand covers the searches Google names; it hides some for privacy. GA4 dates are in the GA4
        property&apos;s time zone.
      </p>
    </div>
  );
}
