import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Mail, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { DashboardBundle, IssueItem, ThemeMode, ThresholdSettings, WhiteSpaceOpportunity } from '../types/pharma';
import { formatINR, formatNumber, formatPct } from '../utils/format';
import { EChartBox } from './EChartBox';
import { HelpTip } from './HelpTip';
import type { EmailDraftPayload } from './EmailModal';

interface IssueCentreViewProps {
  bundle: DashboardBundle;
  thresholds: ThresholdSettings;
  theme: ThemeMode;
  onUpdateThresholds: (next: ThresholdSettings) => void;
  onBuildStrategyIssue: (issue: IssueItem) => void;
  onBuildStrategyWs: (ws: WhiteSpaceOpportunity) => void;
  onEmailDraft: (draft: EmailDraftPayload) => void;
}

const PAGE_SIZE = 20;

export function IssueCentreView({
  bundle,
  thresholds,
  theme,
  onUpdateThresholds,
  onBuildStrategyIssue,
  onBuildStrategyWs,
  onEmailDraft,
}: IssueCentreViewProps) {
  const [tab, setTab] = useState<'issues' | 'whitespace'>('issues');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'High' | 'Medium' | 'Low'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [wsRegionFilter, setWsRegionFilter] = useState<string>('ALL');
  const [showThresholds, setShowThresholds] = useState(false);
  const [draftThresholds, setDraftThresholds] = useState<ThresholdSettings>(thresholds);
  const [page, setPage] = useState(1);
  const [expandedWs, setExpandedWs] = useState<string | null>(null);
  const isDark = theme === 'dark';

  const categories = useMemo(
    () => Object.keys(bundle.issueCounts.byCategory).sort(),
    [bundle.issueCounts.byCategory],
  );

  const filteredIssues = useMemo(() => {
    return bundle.issues.filter((i) => {
      if (severityFilter !== 'ALL' && i.severity !== severityFilter) return false;
      if (categoryFilter !== 'ALL' && i.category !== categoryFilter) return false;
      return true;
    });
  }, [bundle.issues, severityFilter, categoryFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredIssues.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleIssues = filteredIssues.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const filteredWs = useMemo(
    () =>
      wsRegionFilter === 'ALL'
        ? bundle.whiteSpace.opportunities
        : bundle.whiteSpace.opportunities.filter((w) => w.region === wsRegionFilter),
    [bundle.whiteSpace.opportunities, wsRegionFilter],
  );

  const wsHeatmapOption = useMemo(() => {
    const hm = bundle.whiteSpace.heatmap;
    return {
      tooltip: {
        position: 'top',
        formatter: (p: any) => {
          const st = hm.stockists[p.value[1]];
          const sk = hm.skus[p.value[0]];
          const code = p.value[2];
          const lbl = code === 2 ? 'Bought' : code === 1 ? 'Lapsed' : 'Never bought';
          return `<strong>${st}</strong><br/>${sk}<br/>Status: ${lbl}`;
        },
      },
      grid: { left: 140, right: 16, top: 10, bottom: 90 },
      xAxis: {
        type: 'category',
        data: hm.skus.map((s) => (s.length > 15 ? s.slice(0, 15) + '…' : s)),
        axisLabel: { rotate: 45, fontSize: 9, color: isDark ? '#94a3b8' : '#64748b' },
      },
      yAxis: {
        type: 'category',
        data: hm.stockists.map((s) => (s.length > 20 ? s.slice(0, 20) + '…' : s)),
        axisLabel: { fontSize: 9, color: isDark ? '#cbd5e1' : '#334155' },
      },
      visualMap: {
        type: 'piecewise',
        orient: 'horizontal',
        left: 'center',
        top: 0,
        show: false,
        pieces: [
          { value: 0, color: isDark ? '#1e293b' : '#e2e8f0', label: 'Never bought' },
          { value: 1, color: '#d97706', label: 'Lapsed' },
          { value: 2, color: '#0e7a4d', label: 'Bought' },
        ],
      },
      series: [{ type: 'heatmap', data: hm.cells.map(([x, y, v]) => [x, y, v]) }],
    };
  }, [bundle.whiteSpace.heatmap, isDark]);

  const applyThresholds = () => {
    onUpdateThresholds(draftThresholds);
    setShowThresholds(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
            <span>Issue Centre & White Space</span>
            <HelpTip termKey="white_space" />
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {bundle.issueCounts.total} open issues ({bundle.issueCounts.high} High · {bundle.issueCounts.medium} Medium · {bundle.issueCounts.low} Low) · {bundle.whiteSpace.summary.totalOpportunities} white space gaps ({formatINR(bundle.whiteSpace.summary.totalPotentialProfit)} potential profit).
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTab('issues')}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                tab === 'issues' ? 'bg-white dark:bg-[#111a26] text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Issues ({bundle.issueCounts.total})
            </button>
            <button
              type="button"
              onClick={() => setTab('whitespace')}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                tab === 'whitespace' ? 'bg-white dark:bg-[#111a26] text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              White Space ({bundle.whiteSpace.summary.totalOpportunities})
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setDraftThresholds(thresholds);
              setShowThresholds((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Thresholds
          </button>
        </div>
      </div>

      {/* Editable thresholds panel */}
      {showThresholds && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Editable Issue & White Space Thresholds</h2>
            <button
              type="button"
              onClick={applyThresholds}
              className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white"
            >
              Save & update
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            {[
              ['fallingSalesPct', 'Falling sales %'],
              ['marginErosionPts', 'Margin drop pts'],
              ['schemeRatioAlertPct', 'Scheme alert %'],
              ['schemeInequalityPts', 'Scheme gap pts'],
              ['rateVariationPct', 'PTS variation %'],
              ['lapsedDays', 'Lapsed days'],
              ['atRiskDays', 'At-risk days'],
              ['narrowReachPct', 'Narrow reach %'],
              ['concentrationPct', 'Concentration %'],
              ['whiteSpaceMinStockists', 'WS min stockists'],
              ['whiteSpaceMinSharePct', 'WS min share %'],
              ['whiteSpaceConversionPct', 'WS conversion %'],
            ].map(([key, label]) => (
              <div key={key}>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">{label}</label>
                <input
                  type="number"
                  value={(draftThresholds as any)[key]}
                  onChange={(e) =>
                    setDraftThresholds((prev) => ({
                      ...prev,
                      [key]: Number(e.target.value),
                    }))
                  }
                  className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334] font-mono tabular-nums"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'issues' && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'High', 'Medium', 'Low'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setSeverityFilter(s);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                  severityFilter === s
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-transparent'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {s === 'ALL' ? 'All severities' : s}
              </button>
            ))}
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter issues by category"
              className="px-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111a26]"
            >
              <option value="ALL">All categories ({bundle.issues.length})</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c} ({bundle.issueCounts.byCategory[c]})
                </option>
              ))}
            </select>
            <span className="text-xs text-slate-500 ml-auto tabular-nums">
              Showing {visibleIssues.length} of {filteredIssues.length}
            </span>
          </div>

          {visibleIssues.length === 0 ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-8 text-center text-sm text-slate-500">
              No issues match the selected filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {visibleIssues.map((it, idx) => (
                <article
                  key={`${it.id}-${idx}`}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono">{it.id}</span>
                          <span aria-hidden="true">·</span>
                          <span>{it.category}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold ${
                              it.severity === 'High'
                                ? 'text-red-700 dark:text-red-400'
                                : it.severity === 'Medium'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {it.severity} severity
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{it.confidence} conf.</span>
                          {it.trackerStatus && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-[#0f6cbd] dark:text-[#4ba3e3]">{it.trackerStatus}</span>
                            </>
                          )}
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                          {it.title}
                        </h3>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs text-slate-500 dark:text-slate-400">INR at stake</div>
                        <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {formatINR(it.inrAtStake)}
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {it.summary}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 flex-wrap">
                      <span>Formula: {it.formulaText}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        Priority: {it.priorityScore}
                        <HelpTip termKey="priority" />
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        Severity
                        <HelpTip termKey="severity" />
                      </span>
                    </p>

                    {it.evidenceRows.length > 0 && (
                      <div className="overflow-x-auto border border-slate-100 dark:border-slate-800 rounded">
                        <table className="w-full text-[11px]">
                          <thead className="bg-slate-50 dark:bg-[#182334]">
                            <tr>
                              {it.evidenceHeaders.map((h) => (
                                <th key={h} className="px-2 py-1 text-left font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {it.evidenceRows.slice(0, 5).map((r, ri) => (
                              <tr key={ri} className="border-t border-slate-100 dark:border-slate-800/60">
                                {r.map((c, ci) => (
                                  <td key={ci} className="px-2 py-1 font-mono tabular-nums whitespace-nowrap">
                                    {c === null ? '—' : String(c)}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {it.hypotheses.length > 0 && (
                      <div className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                        {it.hypotheses.map((h, hi) => (
                          <div key={hi}>
                            <span className="font-medium text-slate-700 dark:text-slate-300">Hypothesis:</span> {h.cause}{' '}
                            <span className="text-slate-500">— Field check: {h.fieldCheck}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() =>
                        onEmailDraft({
                          subject: `[Issue ${it.id}] ${it.title}`,
                          body: `${it.title}\nSeverity: ${it.severity} | Priority: ${it.priorityScore} | INR at stake: ${formatINR(it.inrAtStake, false)}\n\n${it.summary}\nFormula: ${it.formulaText}\n\nHypotheses:\n${it.hypotheses.map((h) => `- ${h.cause} (Check: ${h.fieldCheck})`).join('\n')}`,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Mail className="w-3.5 h-3.5" /> Email
                    </button>
                    <button
                      type="button"
                      onClick={() => onBuildStrategyIssue(it)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> Build strategy
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span className="tabular-nums">Page {safePage} of {totalPages} (20 cards/page)</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'whitespace' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-400">
              Assumptions: min {thresholds.whiteSpaceMinStockists} stockist(s) or {thresholds.whiteSpaceMinSharePct}% active share · conversion {thresholds.whiteSpaceConversionPct}%
            </div>
            <select
              value={wsRegionFilter}
              onChange={(e) => setWsRegionFilter(e.target.value)}
              aria-label="Filter white space by region"
              className="px-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111a26]"
            >
              <option value="ALL">All regions</option>
              {bundle.whiteSpace.regionsWithData.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>

          {bundle.whiteSpace.heatmap.cells.length > 0 && (
            <EChartBox
              title="Coverage Heatmap: Bought · Lapsed · Never Bought (top 30 × 30)"
              subtitle="Green = Bought · Amber = Lapsed · Grey = Never bought"
              option={wsHeatmapOption}
              height={Math.max(320, Math.min(540, bundle.whiteSpace.heatmap.stockists.length * 18 + 110))}
              theme={theme}
              exportName="white_space_heatmap"
            />
          )}

          <div className="space-y-3">
            {filteredWs.length === 0 ? (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-8 text-center text-sm text-slate-500">
                No white space opportunities match the current threshold/filter.
              </div>
            ) : (
              filteredWs.slice(0, 40).map((ws) => (
                <div
                  key={ws.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono">{ws.id}</span> · {ws.region} · {ws.buyingStockists}/{ws.activeStockistsInRegion} buying ({formatPct(ws.adoptionPct)}) · {ws.neverBoughtStockists} never · {ws.lapsedStockists} lapsed
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {ws.sku}
                      </h3>
                      <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                        Peer median qty: {formatNumber(ws.medianPaidQty, 1)} · PTS ₹{ws.medianPts.toFixed(2)} · Margin {formatPct(ws.medianMarginPct)}
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <div className="text-[11px] text-slate-500">Potential Sales / Profit</div>
                        <div className="text-sm font-semibold font-mono tabular-nums">
                          {formatINR(ws.potentialValue)} <span className="text-emerald-700 dark:text-emerald-400">/ {formatINR(ws.potentialProfit)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onBuildStrategyWs(ws)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5" /> Build strategy
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedWs((cur) => (cur === ws.id ? null : ws.id))}
                    className="text-xs font-medium text-[#0f6cbd] dark:text-[#4ba3e3] hover:underline"
                  >
                    {expandedWs === ws.id ? 'Hide missing stockists' : `Show ${ws.missingStockists.length} missing stockist(s)`}
                  </button>

                  {expandedWs === ws.id && (
                    <div className="overflow-x-auto border border-slate-100 dark:border-slate-800 rounded">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 dark:bg-[#182334]">
                          <tr>
                            <th className="px-2.5 py-1.5 text-left">Stockist</th>
                            <th className="px-2.5 py-1.5 text-left">Status</th>
                            <th className="px-2.5 py-1.5 text-right">
                              <span className="inline-flex items-center gap-1">
                                Likelihood %
                                <HelpTip termKey="likelihood_score" />
                              </span>
                            </th>
                            <th className="px-2.5 py-1.5 text-right">Expected Sales</th>
                            <th className="px-2.5 py-1.5 text-right">Expected Profit</th>
                            <th className="px-2.5 py-1.5 text-left">Last Bought</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ws.missingStockists.slice(0, 25).map((ms) => (
                            <tr key={ms.stockist} className="border-t border-slate-100 dark:border-slate-800/60">
                              <td className="px-2.5 py-1.5 font-medium">{ms.stockist}</td>
                              <td className={`px-2.5 py-1.5 ${ms.status === 'Lapsed' ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500'}`}>
                                {ms.status}
                              </td>
                              <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">{ms.similarityPct.toFixed(1)}%</td>
                              <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">{formatINR(ms.expectedValue)}</td>
                              <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">{formatINR(ms.expectedProfit)}</td>
                              <td className="px-2.5 py-1.5 font-mono text-slate-500">{ms.lastBought || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
