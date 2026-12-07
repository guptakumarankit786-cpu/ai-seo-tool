export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export type SyncRun = {
  id: number;
  status: "running" | "success" | "failed";
  start_date: string;
  end_date: string;
  rows_written: number;
  chunks_total: number;
  chunks_done: number;
  error: string | null;
  started_at: string;
  finished_at: string | null;
};

export type Property = {
  id: number;
  site_url: string;
  permission_level: string;
  last_synced_at: string | null;
  latest_run: SyncRun | null;
  data_start: string | null;
  data_end: string | null;
  pages_inspected: number;
  last_inspected_at: string | null;
  export_uploaded_at: string | null;
  ga4_property_id: number | null; // linked GA4 property (see GscStatus.ga4_properties)
  ga4_manual: boolean; // picked by the user; otherwise matched by website address
};

export type Ga4Property = {
  id: number;
  property: string; // "properties/123"
  display_name: string;
  account_name: string;
  website_url: string | null;
};

export type SyncRequest = { mode: "range"; days: number } | { mode: "latest" };

export type Compare = "previous" | "year" | "custom" | "none";

/** The one date range shared by every report: a preset (`days`) or custom dates, plus the comparison. */
export type DateRange = {
  days: number;
  start: string | null; // custom range (both set) overrides `days`
  end: string | null;
  compare: Compare;
  compareStart: string | null; // with compare = "custom"
  compareEnd: string | null;
};

/** Query parameters for a DateRange. A custom comparison without its dates is sent as "none". */
export function rangeParams(r: DateRange): Record<string, string> {
  const p: Record<string, string> = r.start && r.end ? { start: r.start, end: r.end } : { days: String(r.days) };
  if (r.compare !== "custom") p.compare = r.compare;
  else if (r.compareStart && r.compareEnd) Object.assign(p, { compare: "custom", compare_start: r.compareStart, compare_end: r.compareEnd });
  else p.compare = "none";
  return p;
}

const qs = (r: DateRange, extra: Record<string, string | number> = {}) =>
  new URLSearchParams({ ...rangeParams(r), ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, String(v)])) });

export type Connection = {
  id: number;
  email: string;
  created_at: string;
  analytics: boolean; // read-only GA4 access granted
  properties: Property[];
};

export type GscStatus = {
  configured: boolean;
  nightly_sync_time: string | null; // "02:00" local; null when off
  connections: Connection[];
  ga4_properties: Ga4Property[];
};

export type Totals = {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};

export type Summary = {
  site_url: string;
  start_date: string;
  end_date: string;
  compare: Compare;
  compare_start: string | null; // null with no comparison
  compare_end: string | null;
  totals: Totals;
  previous_totals: Totals | null;
  daily: (Totals & { date: string })[];
  previous_daily: (Totals & { date: string })[];
};

export type DimensionRow = Totals & {
  key: string;
  brand?: boolean | null;
  expected_ctr?: number | null; // pages: site's typical page CTR at this position
  low_ctr?: boolean | null;
  prev_clicks?: number | null; // comparison window; null without a comparison
};
export type TopPagesFilter = "all" | "low_ctr";

export type QuerySegment = "all" | "brand" | "non_brand";

export type BrandTerms = { terms: string[]; suggested: string[]; is_default: boolean };

/** A search that may be the brand: short name, misspelling, or a top first word (sub-brand?). */
export type TermSuggestion = { term: string; kind: "short" | "misspelling" | "word"; clicks: number; example: string };

export type SegmentTotals = { totals: Totals; previous: Totals | null; click_share: number };

export type Segments = {
  start_date: string;
  end_date: string;
  terms: string[];
  brand: SegmentTotals;
  non_brand: SegmentTotals;
  hidden_clicks: number;
  hidden_impressions: number;
  daily: {
    date: string;
    brand_clicks: number;
    non_brand_clicks: number;
    brand_impressions: number;
    non_brand_impressions: number;
  }[];
};

export type KeywordType =
  | "long_tail"
  | "question"
  | "buying"
  | "new"
  | "lost"
  | "rising"
  | "declining"
  | "low_ctr"
  | "zero_clicks"
  | "high_performance"
  | "competitor";

export type KeywordSort = "clicks" | "impressions" | "ctr" | "position" | "click_change" | "query";

export type KeywordRow = Totals & {
  query: string;
  position: number | null;
  prev_clicks: number | null;
  prev_impressions: number | null;
  prev_position: number | null;
  click_change: number;
  expected_ctr: number | null;
  brand: boolean;
  types: KeywordType[];
};

export type KeywordsResponse = {
  start_date: string;
  end_date: string;
  compare: Compare;
  compare_start: string | null;
  compare_end: string | null;
  compare_available: boolean;
  new_available: boolean;
  definitions: {
    long_tail_words: number;
    new_lookback_days: number;
    mover_min_clicks: number;
    mover_min_share: number;
    low_ctr_max_position: number;
    low_ctr_factor: number;
    min_impressions: number;
    high_performance_share: number;
  };
  counts: Record<"all" | KeywordType, number>;
  total: number;
  items: KeywordRow[];
};

export type KeywordQuery = {
  segment: QuerySegment;
  types: KeywordType[];
  search: string;
  sort: KeywordSort;
  order: "asc" | "desc";
  limit: number;
  offset: number;
};

export type PageType = "home" | "collections" | "products" | "blogs" | "pages" | "other" | "shopping";
export type PageFilter =
  | "low_ctr"
  | "high_performance"
  | "rising"
  | "declining"
  | "new"
  | "lost"
  | "zero_clicks"
  | "striking";
export type PageSort = "clicks" | "impressions" | "ctr" | "position" | "click_change" | "page" | Ga4Field;

export type Ga4Field = "sessions" | "key_events" | "orders" | "revenue";

/** GA4 Google-organic totals for the site's linked GA4 property over the report's range. */
export type Ga4Summary = {
  name: string;
  currency: string | null;
  sessions: number;
  key_events: number;
  orders: number;
  revenue: number;
  revenue_tracked: boolean; // false when GA4 counts orders but no order value
  unmatched_sessions: number; // landed on pages GA4 couldn't tie to a page
};

export type PageRow = {
  page: string;
  type: PageType;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number | null;
  prev_clicks: number | null;
  prev_impressions: number | null;
  prev_position: number | null;
  click_change: number;
  expected_ctr: number | null;
  flags: PageFilter[];
  // GA4 Google organic; null without a GA4 link and on Shopping `?` rows
  sessions: number | null;
  key_events: number | null;
  orders: number | null;
  revenue: number | null;
};

export type PageGroup = {
  type: PageType;
  pages: number;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number | null;
  prev_clicks: number | null;
  prev_impressions: number | null;
  prev_ctr: number | null;
  prev_position: number | null;
};

export type PageReport = {
  start_date: string;
  end_date: string;
  compare: Compare;
  compare_start: string | null;
  compare_end: string | null;
  compare_available: boolean;
  new_available: boolean;
  definitions: {
    new_lookback_days: number;
    mover_min_clicks: number;
    mover_min_share: number;
    low_ctr_max_position: number;
    low_ctr_factor: number;
    min_impressions: number;
    high_performance_share: number;
    striking_min_position: number;
    striking_max_position: number;
  };
  groups: PageGroup[];
  counts: Record<string, number>;
  total: number;
  items: PageRow[];
  ga4: Ga4Summary | null;
  ga4_error: string | null;
};

export type Ga4Metrics = { sessions: number; key_events: number; orders: number; revenue: number };

type AiSource = Ga4Metrics & { assistant: string; previous: Ga4Metrics | null };

/** Visits from AI assistants (ChatGPT, Gemini, Perplexity…) from the client's GA4, for the shared period. */
export type AiTraffic = {
  linked: boolean;
  ga4_name: string | null;
  currency: string | null;
  revenue_tracked: boolean;
  start_date: string;
  end_date: string;
  compare: Compare;
  compare_start: string | null;
  compare_end: string | null;
  totals: Ga4Metrics; // free AI visits; ChatGPT ads are in `ads`
  previous: Ga4Metrics | null;
  all_sessions: number;
  previous_all_sessions: number | null;
  assistants: AiSource[];
  ads: AiSource | null;
  daily: { date: string; sessions: number }[];
  previous_daily: { date: string; sessions: number }[];
  pages: (Ga4Metrics & { url: string; assistant: string; previous_sessions: number | null })[];
  error: string | null;
};

export type Ga4Totals = Ga4Metrics & { users: number; engaged_sessions: number };

/** The client's GA4 across every channel for the shared period. */
export type Ga4Overview = {
  linked: boolean;
  ga4_name: string | null;
  currency: string | null;
  revenue_tracked: boolean;
  start_date: string;
  end_date: string;
  compare: Compare;
  compare_start: string | null;
  compare_end: string | null;
  totals: Ga4Totals;
  previous: Ga4Totals | null;
  channels: (Ga4Totals & { channel: string; previous_sessions: number | null })[];
  daily: { date: string; sessions: number }[];
  previous_daily: { date: string; sessions: number }[];
  pages: (Ga4Totals & { url: string })[];
  devices: (Ga4Totals & { device: string })[];
  unassigned_share: number;
  error: string | null;
};

export type PageKeyword = {
  query: string;
  brand: boolean;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  other_pages: number;
};

export type PageDetail = Omit<Summary, "site_url"> & {
  page: string;
  type: PageType;
  flags: PageFilter[];
  expected_ctr: number | null;
  keywords_available: boolean;
  keywords_fetched_at: string | null;
  keywords: PageKeyword[];
  inspection: {
    coverage_state: string | null;
    indexed: boolean;
    last_crawl_time: string | null;
    inspected_at: string | null;
    google_canonical: string | null;
    user_canonical: string | null;
    in_sitemap: boolean;
    advice: Advice | null;
  } | null;
  export_issues: { issue: string; uploaded_at: string; last_crawled: string | null; advice: Advice }[];
  ga4: Ga4Summary | null;
  ga4_page: Record<Ga4Field, number | null> | null;
  ga4_error: string | null;
};

export type DecayCause = "ranking" | "demand" | "ctr" | "sudden" | "mixed";

export type DecayRow = {
  page: string;
  type: PageType;
  clicks: number[];
  impressions: number[];
  before_clicks: number;
  recent_clicks: number;
  before_impressions: number;
  recent_impressions: number;
  before_position: number | null;
  recent_position: number | null;
  drop: number;
  lost_clicks: number;
  cause: DecayCause;
};

export type DecayResponse = {
  available: boolean;
  months: string[];
  definitions: {
    window_months: number;
    min_months: number;
    min_clicks: number;
    min_drop: number;
    min_falling_months: number;
    sudden_drop: number;
    ranking_slip: number;
    cause_drop: number;
  };
  type_counts: Record<string, number>;
  total: number;
  items: DecayRow[];
};

export type PageQuery = {
  types: PageType[];
  filters: PageFilter[];
  search: string;
  sort: PageSort;
  order: "asc" | "desc";
  limit: number;
  offset: number;
};

export type StrikingRow = {
  query: string;
  page: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  other_pages: number;
  brand: boolean;
  target_ctr: number | null;
  potential: number | null;
};

export type StrikingSort = "potential" | "impressions" | "clicks" | "position";

export type StrikingResponse = {
  start_date: string;
  end_date: string;
  fetched_at: string;
  min_position: number;
  max_position: number;
  target_position: number;
  min_impressions: number;
  total: number;
  items: StrikingRow[];
};

export type CannibalRow = {
  query: string;
  brand: boolean;
  clicks: number;
  impressions: number;
  competing_pages: number;
  sitelinks_likely: boolean;
  pages: { page: string; clicks: number; impressions: number; position: number; share: number }[];
};

export type CannibalResponse = {
  start_date: string;
  end_date: string;
  fetched_at: string;
  min_share: number;
  min_impressions: number;
  total: number;
  items: CannibalRow[];
};

/** Page-level views pull keyword+page data live from Google; longer ranges would take minutes. */
export const OPPORTUNITY_MAX_DAYS = 90;

export type SeasonStatus = "in_season" | "coming_up" | "off_season";

type MonthlyRow = {
  query: string;
  brand: boolean;
  impressions: number[];
  total_impressions: number;
  total_clicks: number;
};

export type SeasonalRow = MonthlyRow & { peak_months: number[]; status: SeasonStatus };
export type SpikeRow = MonthlyRow & { spike_month: string; spike_impressions: number; share: number };

type MonthlyResponse = { months: string[]; available: boolean; min_impressions: number; total: number };
export type SeasonalResponse = MonthlyResponse & {
  repeating_months: string[];
  counts: Record<SeasonStatus, number>;
  items: SeasonalRow[];
};
export type SpikesResponse = MonthlyResponse & { items: SpikeRow[] };

export type InspectionRun = {
  id: number;
  status: "running" | "success" | "partial" | "failed";
  urls_known: number;
  urls_queued: number;
  urls_inspected: number;
  urls_failed: number;
  quota_exhausted: boolean;
  error: string | null;
  started_at: string;
  finished_at: string | null;
};

export type Verdict = "fix" | "review" | "ignore";

export type Advice = {
  verdict: Verdict;
  summary: string;
  action: string;
  sitemap_cleanup: boolean;
};

export type IndexingSummary = {
  latest_run: InspectionRun | null;
  known: number;
  inspected: number;
  indexed: number;
  not_indexed: number;
  daily_limit: number;
  used_last_24h: number;
  last_inspected_at: string | null;
  reasons: { reason: string; pages: number; in_sitemap: number; advice: Advice }[];
};

export type ExportReason = {
  reason: string;
  source: string | null;
  validation: string | null;
  pages: number;
  critical: boolean | null;
  advice: Advice;
  urls_uploaded: number;
  urls_uploaded_at: string | null;
};

export type IndexingExport = {
  id: number;
  filename: string;
  uploaded_at: string;
  chart_date: string | null;
  indexed: number | null;
  not_indexed: number | null;
  reasons: ExportReason[];
};

export type UploadResult = {
  kind: "overview" | "issue";
  filename: string;
  issue: string | null;
  reasons: number;
  urls: number;
};

export type InspectedPage = {
  url: string;
  coverage_state: string | null;
  verdict: string | null;
  indexing_state: string | null;
  robots_txt_state: string | null;
  page_fetch_state: string | null;
  google_canonical: string | null;
  user_canonical: string | null;
  last_crawl_time: string | null;
  inspected_at: string | null;
  in_sitemap: boolean;
  in_search: boolean;
};

export type UpdateWindow = 14 | 28;

export type GoogleUpdate = {
  id: string;
  name: string;
  kind: "core" | "spam";
  begin: string;
  end: string | null; // null while rolling out
  url: string;
  note: string | null;
  before_start: string;
  before_end: string;
  after_start: string;
  after_end: string;
  after_days: number;
  ready_on: string;
  status: "ready" | "too_early" | "no_history";
  overlaps: string[];
  site: {
    before_clicks: number;
    after_clicks: number;
    change: number | null;
    before_position: number | null;
    after_position: number | null;
  } | null;
};

export type GoogleUpdates = {
  window: UpdateWindow;
  data_start: string | null;
  data_end: string | null;
  feed_error: string | null;
  updates: GoogleUpdate[];
};

export type ImpactPage = {
  page: string;
  type: PageType;
  before_clicks: number;
  after_clicks: number;
  expected_clicks: number;
  change: number | null;
  vs_expected: number;
  before_impressions: number;
  after_impressions: number;
  before_position: number | null;
  after_position: number | null; // null when the page no longer shows in search
  cause: LossCause;
  lost_by: Record<"ranking" | "gone" | "ctr" | "demand", number> | null;
  advice: { summary: string; action: string; checklist: string[] } | null;
  inspection: { coverage_state: string | null; verdict: string | null; inspected_at: string | null } | null;
};

export type LossCause = "ranking" | "gone" | "ctr" | "demand";

export type UpdateImpact = {
  window: UpdateWindow;
  update: GoogleUpdate;
  definitions: { min_after_days: number; min_clicks: number; click_change: number; position_change: number };
  hurt: ImpactPage[];
  not_update: ImpactPage[];
  keywords_error: string | null;
  gained: ImpactPage[];
};

export type UpdateKeywords = {
  page: string;
  total: number;
  lost_by: Record<"ranking" | "gone" | "ctr" | "demand", number>;
  items: {
    query: string;
    before_clicks: number;
    after_clicks: number;
    before_impressions: number;
    after_impressions: number;
    before_position: number | null;
    after_position: number | null;
    change: number;
    tag: LossCause | "up" | "steady" | "new";
  }[];
  error: string | null;
};

export type ReportSearch = { clicks: number; impressions: number; ctr: number; position: number | null };
export type ReportGa4 = { sessions: number; orders: number; revenue: number; key_events: number };
export type ReportClient = {
  host: string;
  property_id: number;
  site_url: string;
  data_end: string;
  complete: boolean;
  search: ReportSearch | null;
  search_prev: ReportSearch | null;
  search_year: ReportSearch | null;
  ga4_name: string | null;
  currency: string | null;
  ga4: ReportGa4 | null;
  ga4_prev: ReportGa4 | null;
  ga4_year: ReportGa4 | null;
  ga4_error: string | null;
};
export type MonthlyReport = {
  month: string;
  start: string;
  end: string;
  prev_start: string;
  prev_end: string;
  year_start: string;
  year_end: string;
  months: string[];
  clients: ReportClient[];
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const isForm = init?.body instanceof FormData; // browser sets the multipart boundary itself
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: isForm ? init?.headers : { "Content-Type": "application/json", ...init?.headers },
    cache: "no-store",
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = (await res.json()).detail ?? detail;
    } catch {}
    throw new Error(detail);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  status: () => request<GscStatus>("/api/gsc/status"),
  connectUrl: `${API_URL}/api/gsc/oauth/start`,
  disconnect: (connectionId: number) =>
    request<void>(`/api/gsc/connections/${connectionId}`, { method: "DELETE" }),
  refreshProperties: (connectionId: number) =>
    request<Property[]>(`/api/gsc/connections/${connectionId}/refresh-properties`, {
      method: "POST",
    }),
  property: (id: number) => request<Property>(`/api/gsc/properties/${id}`),
  sync: (id: number, body: SyncRequest) =>
    request<SyncRun>(`/api/gsc/properties/${id}/sync`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  summary: (id: number, r: DateRange) => request<Summary>(`/api/gsc/properties/${id}/summary?${qs(r)}`),
  queries: (id: number, r: DateRange, limit = 50, segment: QuerySegment = "all") =>
    request<DimensionRow[]>(
      `/api/gsc/properties/${id}/queries?${qs(r, { limit, segment })}`,
    ),
  brandTerms: (id: number) => request<BrandTerms>(`/api/gsc/properties/${id}/brand-terms`),
  brandSuggestions: (id: number) =>
    request<TermSuggestion[]>(`/api/gsc/properties/${id}/brand-terms/suggestions`),
  /** Link a GA4 property (null = none) or go back to automatic matching. */
  setGa4: (id: number, link: { auto: true } | { ga4_property_id: number | null }) =>
    request<Property>(`/api/gsc/properties/${id}/ga4`, { method: "PUT", body: JSON.stringify(link) }),
  setBrandTerms: (id: number, terms: string[] | null) =>
    request<BrandTerms>(`/api/gsc/properties/${id}/brand-terms`, {
      method: "PUT",
      body: JSON.stringify({ terms }),
    }),
  segments: (id: number, r: DateRange) => request<Segments>(`/api/gsc/properties/${id}/segments?${qs(r)}`),
  pages: (id: number, r: DateRange, limit = 50, filter: TopPagesFilter = "all") =>
    request<DimensionRow[]>(`/api/gsc/properties/${id}/pages?${qs(r, { limit, filter })}`),
  keywords: (id: number, r: DateRange, q: KeywordQuery) => {
    const params = qs(r, {
      segment: q.segment,
      sort: q.sort,
      order: q.order,
      limit: String(q.limit),
      offset: String(q.offset),
    });
    q.types.forEach((t) => params.append("types", t));
    if (q.search.trim()) params.set("search", q.search.trim());
    return request<KeywordsResponse>(`/api/gsc/properties/${id}/keywords?${params}`);
  },
  ga4Overview: (id: number, r: DateRange) => request<Ga4Overview>(`/api/gsc/properties/${id}/ga4-overview?${qs(r)}`),
  aiTraffic: (id: number, r: DateRange) => request<AiTraffic>(`/api/gsc/properties/${id}/ai-traffic?${qs(r)}`),
  pageReport: (id: number, r: DateRange, q: PageQuery) => {
    const params = qs(r, {
      sort: q.sort,
      order: q.order,
      limit: String(q.limit),
      offset: String(q.offset),
    });
    q.types.forEach((t) => params.append("type", t));
    q.filters.forEach((f) => params.append("filter", f));
    if (q.search.trim()) params.set("search", q.search.trim());
    return request<PageReport>(`/api/gsc/properties/${id}/page-report?${params}`);
  },
  pageDetail: (id: number, url: string, r: DateRange) =>
    request<PageDetail>(`/api/gsc/properties/${id}/page-detail?${qs(r, { url })}`),
  pageDecay: (id: number, types: PageType[], limit: number, offset: number) => {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    types.forEach((t) => params.append("type", t));
    return request<DecayResponse>(`/api/gsc/properties/${id}/page-decay?${params}`);
  },
  monthlyReport: (month?: string) => request<MonthlyReport>(`/api/reports/monthly${month ? `?month=${month}` : ""}`),
  googleUpdates: (id: number, window: UpdateWindow) =>
    request<GoogleUpdates>(`/api/gsc/properties/${id}/google-updates?window=${window}`),
  updateImpact: (id: number, updateId: string, window: UpdateWindow) =>
    request<UpdateImpact>(
      `/api/gsc/properties/${id}/google-updates/${encodeURIComponent(updateId)}?window=${window}`,
    ),
  // A plain link: the backend sends the Markdown report as a file download.
  updateReportUrl: (id: number, updateId: string, window: UpdateWindow) =>
    `${API_URL}/api/gsc/properties/${id}/google-updates/${encodeURIComponent(updateId)}/report?window=${window}`,
  updateKeywords: (id: number, updateId: string, window: UpdateWindow, page: string) =>
    request<UpdateKeywords>(
      `/api/gsc/properties/${id}/google-updates/${encodeURIComponent(updateId)}/keywords?${new URLSearchParams({
        window: String(window),
        page,
      })}`,
    ),
  competitorTerms: (id: number) => request<{ terms: string[] }>(`/api/gsc/properties/${id}/competitor-terms`),
  setCompetitorTerms: (id: number, terms: string[]) =>
    request<{ terms: string[] }>(`/api/gsc/properties/${id}/competitor-terms`, {
      method: "PUT",
      body: JSON.stringify({ terms }),
    }),
  seasonal: (id: number, segment: QuerySegment, status: SeasonStatus | null, limit = 100, offset = 0) =>
    request<SeasonalResponse>(
      `/api/gsc/properties/${id}/keywords/seasonal?segment=${segment}${status ? `&status=${status}` : ""}&limit=${limit}&offset=${offset}`,
    ),
  spikes: (id: number, segment: QuerySegment, limit = 100, offset = 0) =>
    request<SpikesResponse>(`/api/gsc/properties/${id}/keywords/spikes?segment=${segment}&limit=${limit}&offset=${offset}`),
  strikingDistance: (id: number, r: DateRange, segment: QuerySegment, sort: StrikingSort, limit = 100, offset = 0) =>
    request<StrikingResponse>(
      `/api/gsc/properties/${id}/opportunities/striking-distance?${qs(r, { segment, sort, limit, offset })}`,
    ),
  cannibalisation: (id: number, r: DateRange, segment: QuerySegment, limit = 100, offset = 0) =>
    request<CannibalResponse>(
      `/api/gsc/properties/${id}/opportunities/cannibalisation?${qs(r, { segment, limit, offset })}`,
    ),
  indexing: (id: number) => request<IndexingSummary>(`/api/gsc/properties/${id}/indexing`),
  startInspection: (id: number) =>
    request<InspectionRun>(`/api/gsc/properties/${id}/indexing`, { method: "POST" }),
  inspectedPages: (id: number, reason: string, limit = 100, offset = 0) =>
    request<{ total: number; items: InspectedPage[] }>(
      `/api/gsc/properties/${id}/indexing/pages?reason=${encodeURIComponent(reason)}&limit=${limit}&offset=${offset}`,
    ),
  indexingExport: (id: number) =>
    request<IndexingExport | null>(`/api/gsc/properties/${id}/indexing/export`),
  uploadIndexingExport: (id: number, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<UploadResult>(`/api/gsc/properties/${id}/indexing/uploads`, { method: "POST", body });
  },
  exportPages: (id: number, reason: string, limit = 100, offset = 0) =>
    request<{ total: number; uploaded_at: string | null; items: { url: string; last_crawled: string | null }[] }>(
      `/api/gsc/properties/${id}/indexing/export/pages?reason=${encodeURIComponent(reason)}&limit=${limit}&offset=${offset}`,
    ),
};

export const fmt = {
  int: (n: number) => n.toLocaleString("en-US"),
  pct: (n: number) => `${(n * 100).toFixed(2)}%`,
  pos: (n: number) => n.toFixed(1),
  money: (n: number, currency: string | null) =>
    currency
      ? n.toLocaleString("en-US", { style: "currency", currency, maximumFractionDigits: 0 })
      : Math.round(n).toLocaleString("en-US"),
  /** "Oct 12", or "Jun 14, 2025" when not in the current year. */
  date: (iso: string) => {
    const d = new Date(iso + (iso.length === 10 ? "T00:00:00" : ""));
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
    });
  },
  month: (iso: string) =>
    new Date(iso + (iso.length === 10 ? "T00:00:00" : "")).toLocaleDateString("en-US", {
      month: "short",
      year: "2-digit",
    }),
  dateTime: (iso: string) =>
    new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }),
};

/** Human-readable label for a GSC property: "sc-domain:x.com" -> "x.com (Domain)". */
export function propertyLabel(siteUrl: string) {
  if (siteUrl.startsWith("sc-domain:")) {
    return { name: siteUrl.slice("sc-domain:".length), kind: "Domain" };
  }
  return { name: siteUrl.replace(/^https?:\/\//, "").replace(/\/$/, ""), kind: "URL prefix" };
}
