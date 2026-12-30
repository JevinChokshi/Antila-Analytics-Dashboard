import { useMemo, useState } from 'react';
import { Bookmark, Download, Play, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import type {
  DashboardBundle,
  SavedQueryPlan,
  SearchResultPayload,
  ThemeMode,
  TokenUsageState,
} from '../types/pharma';
import { pyodideClient } from '../lib/pyodideClient';
import { runAiSearch } from '../utils/aiRelay';
import { exportCsv, exportExcel } from '../utils/exports';
import { shortKeyHash } from '../utils/format';
import { getCachedSearchResult, setCachedSearchResult } from '../utils/storage';
import { EChartBox } from './EChartBox';

interface GlobalSearchViewProps {
  bundle: DashboardBundle;
  theme: ThemeMode;
  tokenUsage: TokenUsageState;
  savedPlans: SavedQueryPlan[];
  onRecordTokens: (tokens: number) => void;
  onSavePlan: (plan: SavedQueryPlan) => void;
  onDeletePlan: (id: string) => void;
}

const EXAMPLE_QUERIES = [
  'qty of MUPSIN 5GM sold',
  'bills where DIPLOT-P was only free',
  'products with high margin but low sales',
  'top 10 stockists by profit',
  'why is Delhi profit changing?',
];

const QUERY_COLS = [
  'Region', 'Stockist Name', 'Stockist Code', 'Bill No', 'Date_Str',
  'Product', 'Pack', 'SKU', 'Batch No', 'Line Type', 'Qty', 'Free Qty',
  'Purchase Rate', 'PTS', 'GST %', 'Item Amount', 'Profit',
];

const QUERY_OPS = [
  ['contains', 'contains'],
  ['eq', 'equals'],
  ['neq', 'not equals'],
  ['gt', '>'],
  ['gte', '>='],
  ['lt', '<'],
  ['lte', '<='],
  ['not_contains', 'does not contain'],
];

export function GlobalSearchView({
  bundle,
  theme,
  tokenUsage,
  savedPlans,
  onRecordTokens,
  onSavePlan,
  onDeletePlan,
}: GlobalSearchViewProps) {
  const [mode, setMode] = useState<'ask' | 'builder'>('ask');
  const [query, setQuery] = useState('');
  const [highPct, setHighPct] = useState(75);
  const [lowPct, setLowPct] = useState(25);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SearchResultPayload | null>(null);
  const [lastPlan, setLastPlan] = useState<Record<string, any> | null>(null);

  // Query builder state (pure Python, zero AI)
  const [qbLogic, setQbLogic] = useState<'AND' | 'OR'>('AND');
  const [qbConditions, setQbConditions] = useState<Array<{ col: string; op: string; val: string }>>([
    { col: 'Region', op: 'contains', val: '' },
  ]);
  const [qbGroupBy, setQbGroupBy] = useState<string>('SKU');
  const [qbSortBy, setQbSortBy] = useState<string>('sales');
  const [qbLimit, setQbLimit] = useState<number>(30);
  const isDark = theme === 'dark';

  const autocompleteItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const pool = [
      ...bundle.products.slice(0, 60).map((p) => p.product),
      ...bundle.regions.map((r) => r.region),
      ...bundle.stockists.slice(0, 40).map((s) => s.stockist),
    ];
    return Array.from(new Set(pool.filter((x) => x.toLowerCase().includes(q)))).slice(0, 6);
  }, [query, bundle.products, bundle.regions, bundle.stockists]);

  const executeSearch = async (rawQ: string) => {
    const cleanQ = rawQ.trim();
    if (!cleanQ) return;
    setQuery(cleanQ);
    setLoading(true);
    try {
      // Step 1: Python first (zero tokens)
      const directRes = await pyodideClient.searchDirect(cleanQ, lastPlan, { highPct, lowPct });
      if (directRes?.handled) {
        const payload: SearchResultPayload = {
          query: cleanQ,
          source: 'Direct',
          understoodAs: directRes.understoodAs || cleanQ,
          rulesUsed: directRes.rulesUsed || [],
          clarifyingQuestion: directRes.clarifyingQuestion || null,
          answerText: directRes.answerText || '',
          headers: directRes.headers || [],
          rows: directRes.rows || [],
          totalRows: directRes.totalRows || 0,
          othersSummary: directRes.othersSummary || null,
          chartHint: directRes.chartHint || null,
          queryPlan: directRes.queryPlan || {},
          tokensUsed: 0,
          cached: false,
        };
        setResult(payload);
        setLastPlan(directRes.queryPlan || null);
        return;
      }

      // Step 2: Check IndexedDB cache for identical AI question on same data hash
      const cacheKey = `search_${bundle.cleaning.fileHash}_${shortKeyHash(cleanQ.toLowerCase())}`;
      const cached = await getCachedSearchResult(cacheKey);
      if (cached) {
        setResult({ ...cached, cached: true, tokensUsed: 0 });
        setLastPlan(cached.queryPlan || null);
        return;
      }

      // Call Gemini relay with compact context & section 9 Python tools
      const aiRes = await runAiSearch({
        query: cleanQ,
        bundle,
        prevPlan: lastPlan,
        tokenLimitRemaining: Math.max(0, tokenUsage.limit - tokenUsage.used),
      });
      setResult(aiRes);
      setLastPlan(aiRes.queryPlan || null);
      if (aiRes.tokensUsed > 0) {
        onRecordTokens(aiRes.tokensUsed);
        await setCachedSearchResult(cacheKey, aiRes);
      }
    } catch (err: any) {
      setResult({
        query: cleanQ,
        source: 'AI',
        understoodAs: 'Error',
        rulesUsed: [],
        clarifyingQuestion: null,
        answerText: err?.message || 'Search failed.',
        headers: [],
        rows: [],
        totalRows: 0,
        othersSummary: null,
        chartHint: null,
        queryPlan: {},
        tokensUsed: 0,
        cached: false,
        error: err?.message,
      });
    } finally {
      setLoading(false);
    }
  };

  const runBuilder = async () => {
    setLoading(true);
    try {
      const validConds = qbConditions.filter((c) => c.val.trim() !== '');
      const plan = {
        filters: validConds.length
          ? { logic: qbLogic, conditions: validConds }
          : null,
        groupBy: qbGroupBy === 'NONE' ? null : qbGroupBy,
        sortBy: qbSortBy,
        sortDir: 'desc',
        limit: qbLimit,
      };
      const res = await pyodideClient.runQueryBuilder(plan);
      setResult({
        query: 'Custom Query Builder',
        source: 'Direct',
        understoodAs: `Grouped by ${qbGroupBy === 'NONE' ? 'Raw rows' : qbGroupBy} · ${validConds.length} condition(s) (${qbLogic})`,
        rulesUsed: ['Built from your query selections'],
        clarifyingQuestion: null,
        answerText: `Returned ${res.rows?.length || 0} of ${res.totalRows || 0} matching row(s).`,
        headers: res.headers || [],
        rows: res.rows || [],
        totalRows: res.totalRows || 0,
        othersSummary: null,
        chartHint: qbGroupBy !== 'NONE' && res.rows?.length ? { type: 'bar', xCol: 0, yCol: 1, title: `${qbGroupBy} Breakdown` } : null,
        queryPlan: plan,
        tokensUsed: 0,
        cached: false,
      });
    } finally {
      setLoading(false);
    }
  };

  const chartOption = useMemo(() => {
    if (!result?.chartHint || result.rows.length === 0) return null;
    const { xCol, yCol } = result.chartHint;
    const subset = result.rows.slice(0, 15);
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 56, right: 20, top: 20, bottom: 56 },
      xAxis: {
        type: 'category',
        data: subset.map((r) => {
          const s = String(r[xCol] ?? '');
          return s.length > 14 ? s.slice(0, 14) + '…' : s;
        }),
        axisLabel: { rotate: 30, fontSize: 10, color: isDark ? '#94a3b8' : '#64748b' },
      },
      yAxis: {
        type: 'value',
        axisLabel: { fontSize: 10, color: isDark ? '#94a3b8' : '#64748b' },
        splitLine: { lineStyle: { color: isDark ? '#1e293b' : '#e2e8f0' } },
      },
      series: [
        {
          type: 'bar',
          data: subset.map((r) => Number(r[yCol] ?? 0)),
          itemStyle: { color: isDark ? '#4ba3e3' : '#0f6cbd', borderRadius: [4, 4, 0, 0] },
          barMaxWidth: 32,
        },
      ],
    };
  }, [result, isDark]);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Global Search
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Ask any business question in plain English or Hinglish — top products, falling regions, margins, or comparisons.
          </p>
        </div>
        <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setMode('ask')}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              mode === 'ask' ? 'bg-white dark:bg-[#111a26] text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Ask in plain English
          </button>
          <button
            type="button"
            onClick={() => setMode('builder')}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              mode === 'builder' ? 'bg-white dark:bg-[#111a26] text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Filter Builder
          </button>
        </div>
      </div>

      {mode === 'ask' ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-4 space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              executeSearch(query);
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask about any product, stockist, bill, batch, free-only lines, or follow up with 'only in Delhi'..."
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0f6cbd]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 text-sm font-medium rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white disabled:opacity-50 whitespace-nowrap"
            >
              {loading ? 'Searching...' : 'Search'}
            </button>
          </form>

          {autocompleteItems.length > 0 && (
            <div className="flex flex-wrap gap-1.5 text-xs">
              <span className="text-slate-400 py-0.5">Matches:</span>
              {autocompleteItems.map((it) => (
                <button
                  key={it}
                  type="button"
                  onClick={() => executeSearch(it)}
                  className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"
                >
                  {it}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap gap-2 text-xs">
              {EXAMPLE_QUERIES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => executeSearch(ex)}
                  className="text-[#0f6cbd] dark:text-[#4ba3e3] hover:underline"
                >
                  “{ex}”
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <label className="flex items-center gap-1">
                High ≥ P
                <input
                  type="number"
                  value={highPct}
                  onChange={(e) => setHighPct(Number(e.target.value) || 75)}
                  className="w-12 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334] font-mono"
                />
              </label>
              <label className="flex items-center gap-1">
                Low ≤ P
                <input
                  type="number"
                  value={lowPct}
                  onChange={(e) => setLowPct(Number(e.target.value) || 25)}
                  className="w-12 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334] font-mono"
                />
              </label>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5">
              Logic:
              <select
                value={qbLogic}
                onChange={(e) => setQbLogic(e.target.value as 'AND' | 'OR')}
                className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334]"
              >
                <option value="AND">Match ALL (AND)</option>
                <option value="OR">Match ANY (OR)</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              Group by:
              <select
                value={qbGroupBy}
                onChange={(e) => setQbGroupBy(e.target.value)}
                className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334]"
              >
                <option value="NONE">Raw rows (no grouping)</option>
                <option value="SKU">SKU</option>
                <option value="Product">Product</option>
                <option value="Region">Region</option>
                <option value="Stockist Name">Stockist</option>
                <option value="Bill No">Bill No</option>
                <option value="Batch No">Batch No</option>
                <option value="_month">Month</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              Sort by:
              <select
                value={qbSortBy}
                onChange={(e) => setQbSortBy(e.target.value)}
                className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334]"
              >
                <option value="sales">Sales</option>
                <option value="gross_profit">Profit</option>
                <option value="margin_pct">Margin %</option>
                <option value="qty">Paid Qty</option>
                <option value="free_qty">Free Qty</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              Top N:
              <input
                type="number"
                value={qbLimit}
                onChange={(e) => setQbLimit(Number(e.target.value) || 30)}
                className="w-16 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334] font-mono"
              />
            </label>
          </div>

          <div className="space-y-2">
            {qbConditions.map((c, idx) => (
              <div key={idx} className="flex flex-wrap items-center gap-2">
                <select
                  value={c.col}
                  onChange={(e) =>
                    setQbConditions((prev) => prev.map((x, i) => (i === idx ? { ...x, col: e.target.value } : x)))
                  }
                  className="px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334]"
                >
                  {QUERY_COLS.map((col) => (
                    <option key={col} value={col}>{col}</option>
                  ))}
                </select>
                <select
                  value={c.op}
                  onChange={(e) =>
                    setQbConditions((prev) => prev.map((x, i) => (i === idx ? { ...x, op: e.target.value } : x)))
                  }
                  className="px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334]"
                >
                  {QUERY_OPS.map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={c.val}
                  onChange={(e) =>
                    setQbConditions((prev) => prev.map((x, i) => (i === idx ? { ...x, val: e.target.value } : x)))
                  }
                  placeholder="value..."
                  className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334]"
                />
                {qbConditions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setQbConditions((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-slate-400 hover:text-red-600"
                    aria-label="Remove condition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setQbConditions((prev) => [...prev, { col: 'Product', op: 'contains', val: '' }])}
              className="inline-flex items-center gap-1 text-[#0f6cbd] dark:text-[#4ba3e3] font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> Add condition
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={runBuilder}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white font-medium"
            >
              <Play className="w-3.5 h-3.5" /> Run query
            </button>
          </div>
        </div>
      )}

      {/* Search result */}
      {result && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-[#0f6cbd] dark:text-[#4ba3e3]">
                  {result.source === 'AI' ? 'Written analysis' : 'Instant answer'}
                </span>
                {result.truncated && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-700 dark:text-amber-400 font-medium">Summary shortened — ask a narrower question</span>
                  </>
                )}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                <strong className="text-slate-700 dark:text-slate-300">Understood as:</strong> {result.understoodAs}
              </div>
              {result.rulesUsed.length > 0 && (
                <div className="text-[11px] text-slate-500">
                  Rules: {result.rulesUsed.join(' · ')}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onSavePlan({
                    id: `QP-${shortKeyHash(result.query + Date.now())}`,
                    query: result.query,
                    understoodAs: result.understoodAs,
                    plan: result.queryPlan,
                    source: result.source,
                    createdAt: new Date().toISOString(),
                    tokensUsed: result.tokensUsed,
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Bookmark className="w-3.5 h-3.5" /> Save plan
              </button>
              {result.rows.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => exportCsv(result.headers, result.rows, 'search_results')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5" /> CSV
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportExcel([{ name: 'Results', headers: result.headers, rows: result.rows }], 'search_results')
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Excel
                  </button>
                </>
              )}
            </div>
          </div>

          <p className="text-sm text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-wrap">
            {result.answerText}
          </p>

          {result.unverifiedNumbers && result.unverifiedNumbers.length > 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              Figures that could not be matched to your report were left out: {result.unverifiedNumbers.join(', ')}
            </p>
          )}

          {chartOption && (
            <EChartBox title={result.chartHint?.title} option={chartOption} height={240} theme={theme} exportName="search_chart" />
          )}

          {result.rows.length > 0 && (
            <div className="overflow-x-auto border border-slate-100 dark:border-slate-800 rounded">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-[#182334]">
                  <tr>
                    {result.headers.map((h) => (
                      <th key={h} className="px-3 py-2 text-left font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((r, ri) => (
                    <tr key={ri} className="border-t border-slate-100 dark:border-slate-800/60">
                      {r.map((c, ci) => (
                        <td key={ci} className="px-3 py-1.5 font-mono tabular-nums whitespace-nowrap">
                          {c === null || c === undefined ? '—' : String(c)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Saved query plans */}
      {savedPlans.length > 0 && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-4 space-y-2">
          <h2 className="text-sm font-semibold">Saved Searches</h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {savedPlans.map((sp) => (
              <div key={sp.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                <button
                  type="button"
                  onClick={() => executeSearch(sp.query)}
                  className="text-left min-w-0 hover:text-[#0f6cbd] dark:hover:text-[#4ba3e3]"
                >
                  <div className="font-medium truncate">{sp.query}</div>
                  <div className="text-slate-500 truncate">{sp.understoodAs}</div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeletePlan(sp.id)}
                  aria-label="Delete saved query plan"
                  className="p-1.5 text-slate-400 hover:text-red-600 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
