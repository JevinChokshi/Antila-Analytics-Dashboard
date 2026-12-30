import { useEffect, useMemo, useState } from 'react';
import { CheckSquare, Download, FileText, Mail, Square } from 'lucide-react';
import type { DashboardBundle, ThemeMode, TrackerFile } from '../types/pharma';
import { pyodideClient } from '../lib/pyodideClient';
import { downloadBlob } from '../utils/exports';
import {
  buildBridgeChartOption,
  buildForecastChartOption,
  buildMonthlyTrendOption,
  buildRegionalChartOption,
  EDITION_DEFAULT_SECTIONS,
  generateManagementReportPdf,
  REPORT_SECTIONS,
  type ReportEdition,
  type ReportSectionKey,
} from '../utils/reportPdf';
import { EChartBox } from './EChartBox';
import { HelpTip } from './HelpTip';
import type { EmailDraftPayload } from './EmailModal';

interface ReportViewProps {
  bundle: DashboardBundle;
  tracker: TrackerFile;
  theme: ThemeMode;
  targetInr: number;
  onEmailDraft: (draft: EmailDraftPayload) => void;
}

export function ReportView({ bundle, tracker, theme, targetInr, onEmailDraft }: ReportViewProps) {
  const [report, setReport] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [edition, setEdition] = useState<ReportEdition>('management');
  const [selected, setSelected] = useState<ReportSectionKey[]>(EDITION_DEFAULT_SECTIONS.management);
  const [exporting, setExporting] = useState(false);

  const isDark = theme === 'dark';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    pyodideClient
      .getManagementReport(tracker, targetInr)
      .then((res) => {
        if (!active) return;
        if (res?.error) setError(res.error);
        else setReport(res);
      })
      .catch(() => {
        if (!active) return;
        setError('Could not prepare the report right now. Please re-open your sales report.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [bundle.cleaning.fileHash, bundle.kpis.netSales, tracker, targetInr]);

  const applyEdition = (ed: ReportEdition) => {
    setEdition(ed);
    setSelected(EDITION_DEFAULT_SECTIONS[ed]);
  };

  const toggleSection = (key: ReportSectionKey) => {
    setSelected((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const orderedSelected = useMemo(
    () => REPORT_SECTIONS.filter((s) => selected.includes(s.key)).map((s) => s.key),
    [selected],
  );

  const handleDownloadPdf = async () => {
    if (!report || !orderedSelected.length) return;
    setExporting(true);
    try {
      const blob = await generateManagementReportPdf(report, edition, orderedSelected);
      downloadBlob(blob, `Antila_${edition}_report_${bundle.cleaning.dateMax}.pdf`);
    } finally {
      setExporting(false);
    }
  };

  const handleEmailPdf = async () => {
    if (!report || !orderedSelected.length) return;
    setExporting(true);
    try {
      const blob = await generateManagementReportPdf(report, edition, orderedSelected);
      const edTitle = edition === 'management' ? 'Management' : edition === 'sales' ? 'Sales' : 'Marketing';
      onEmailDraft({
        subject: `Antila Lifescience ${edTitle} Report — ${bundle.cleaning.fyLabel} (${bundle.cleaning.dateMax})`,
        body: `Hello,\n\nPlease find attached the ${edTitle} Review Report for ${bundle.cleaning.dateMin} to ${bundle.cleaning.dateMax}.\n\nKey takeaway: ${report.summary?.takeaway || ''}\n\nNote: All price, discount, and promotional actions require internal compliance review (including DPCO/NPPA and UCPMP).`,
        attachment: {
          filename: `Antila_${edition}_report_${bundle.cleaning.dateMax}.pdf`,
          contentType: 'application/pdf',
          blob,
        },
      });
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 max-w-6xl mx-auto">
        <div className="h-8 w-64 rounded-lg bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
        <div className="h-44 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
        <div className="h-64 rounded-2xl bg-slate-200/50 dark:bg-slate-800/50 animate-pulse" />
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="max-w-3xl mx-auto rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-8 text-center">
        <FileText className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Report not available yet</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{error || 'Upload a sales report to prepare your 13-section review.'}</p>
      </div>
    );
  }

  const show = (k: ReportSectionKey) => selected.includes(k);

  const renderDataTable = (headers: string[], rows: any[][]) => {
    if (!rows?.length) {
      return <p className="text-xs text-slate-500 dark:text-slate-400 py-3">Not enough data for this section.</p>;
    }
    return (
      <div className="overflow-x-auto rounded-xl border border-slate-200/70 dark:border-slate-800">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-100/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
            <tr>
              {headers.map((h) => (
                <th key={h} className="px-3 py-2 font-semibold whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
            {rows.map((r, rIdx) => (
              <tr key={rIdx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                {r.map((cell, cIdx) => (
                  <td key={cIdx} className="px-3 py-2 text-slate-700 dark:text-slate-200 whitespace-nowrap tabular-nums">
                    {cell === null || cell === undefined ? '—' : String(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Management Report
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Ready-to-share 13-section monthly review built directly from your sales figures and saved action plans.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exporting || orderedSelected.length === 0}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Preparing PDF...' : 'Download PDF'}
          </button>
          <button
            type="button"
            disabled={exporting || orderedSelected.length === 0}
            onClick={handleEmailPdf}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-sm font-medium disabled:opacity-50"
          >
            <Mail className="w-4 h-4" />
            Send via Gmail
          </button>
        </div>
      </div>

      {/* Edition & Section Selector */}
      <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/75 dark:bg-slate-900/65 backdrop-blur-xl p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">Edition:</span>
            {(['management', 'sales', 'marketing'] as ReportEdition[]).map((ed) => (
              <button
                key={ed}
                type="button"
                onClick={() => applyEdition(ed)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                  edition === ed
                    ? 'bg-[#0f6cbd] text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {ed}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {orderedSelected.length} of 13 sections included (PDF adds Contents & page numbers automatically)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {REPORT_SECTIONS.map((sec) => {
            const on = selected.includes(sec.key);
            return (
              <button
                key={sec.key}
                type="button"
                onClick={() => toggleSection(sec.key)}
                className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-left transition-colors ${
                  on
                    ? 'border-[#0f6cbd]/40 bg-[#0f6cbd]/5 dark:bg-[#4ba3e3]/10'
                    : 'border-slate-200/70 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                {on ? (
                  <CheckSquare className="w-4 h-4 text-[#0f6cbd] dark:text-[#4ba3e3] shrink-0 mt-0.5" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {sec.num}. {sec.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{sec.subtitle}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline Preview */}
      <div className="space-y-5">
        {show('cover') && (
          <section className="rounded-2xl overflow-hidden border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl shadow-sm">
            <div className="bg-gradient-to-r from-[#0f6cbd] to-[#115ea3] text-white p-6">
              <div className="text-xs font-semibold tracking-wider uppercase opacity-85">Antila Lifescience</div>
              <h2 className="text-2xl font-bold mt-1">{report.cover?.title}</h2>
              <p className="text-sm opacity-90 mt-1">{report.cover?.period}</p>
            </div>
            <div className="p-5 grid sm:grid-cols-3 gap-4 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400">Latest bill date</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{report.cover?.dataDate}</div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Data-quality status</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{report.cover?.dataQualityStatus}</div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Report version</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 capitalize">{edition} edition</div>
              </div>
            </div>
          </section>
        )}

        {show('summary') && (
          <section className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-6 space-y-4 shadow-sm">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0f6cbd] dark:text-[#4ba3e3]">Section 2</div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">One-Page Summary</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 italic">{report.summary?.takeaway}</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {(report.summary?.kpis || []).map((kp: any) => (
                <div key={kp.label} className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{kp.label}</div>
                  <div className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">{kp.value}</div>
                  <div className="text-[11px] text-[#0f6cbd] dark:text-[#4ba3e3] mt-0.5">{kp.change}</div>
                </div>
              ))}
            </div>
            <div className="grid md:grid-cols-3 gap-4 text-xs">
              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/50 p-4 space-y-2">
                <div className="font-semibold text-emerald-800 dark:text-emerald-300">3 Key Wins</div>
                {(report.summary?.wins || []).map((w: string, i: number) => (
                  <p key={i} className="text-slate-700 dark:text-slate-200">• {w}</p>
                ))}
              </div>
              <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-900/50 p-4 space-y-2">
                <div className="font-semibold text-rose-800 dark:text-rose-300">3 Key Concerns</div>
                {(report.summary?.concerns || []).map((c: string, i: number) => (
                  <p key={i} className="text-slate-700 dark:text-slate-200">• {c}</p>
                ))}
              </div>
              <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/60 dark:border-sky-900/50 p-4 space-y-2">
                <div className="font-semibold text-sky-800 dark:text-sky-300">Decisions Needed</div>
                {(report.summary?.decisions || []).map((d: string, i: number) => (
                  <p key={i} className="text-slate-700 dark:text-slate-200">• {d}</p>
                ))}
              </div>
            </div>
            {report.monthly?.length > 0 && (
              <EChartBox
                title="Monthly Sales & Profit Trend"
                option={buildMonthlyTrendOption(report.monthly, isDark)}
                height={250}
                theme={theme}
              />
            )}
          </section>
        )}

        {show('scorecard') && (
          <section className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-6 space-y-3 shadow-sm">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0f6cbd] dark:text-[#4ba3e3]">Section 3</div>
            <h3 className="text-lg font-semibold flex items-center gap-1.5">Scorecard <HelpTip termKey="run_rate" /></h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 italic">{report.scorecard?.takeaway}</p>
            {renderDataTable(report.scorecard?.headers || [], report.scorecard?.rows || [])}
          </section>
        )}

        {show('bridge') && (
          <section className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-6 space-y-4 shadow-sm">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0f6cbd] dark:text-[#4ba3e3]">Section 4</div>
              <h3 className="text-lg font-semibold">Why Sales & Profit Changed</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 italic mt-1">{report.bridge?.takeaway}</p>
            </div>
            {report.bridge?.chart?.length > 0 && (
              <EChartBox
                title="Profit Change Bridge"
                option={buildBridgeChartOption(report.bridge.chart, isDark)}
                height={260}
                theme={theme}
              />
            )}
            {renderDataTable(report.bridge?.headers || [], report.bridge?.rows || [])}
          </section>
        )}

        {show('productReview') && (
          <section className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-6 space-y-3 shadow-sm">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0f6cbd] dark:text-[#4ba3e3]">Section 5</div>
            <h3 className="text-lg font-semibold">Product Review (Grow / Protect / Fix / Review)</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 italic">{report.productReview?.takeaway}</p>
            {renderDataTable(report.productReview?.headers || [], report.productReview?.rows || [])}
          </section>
        )}

        {show('regionReview') && (
          <section className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-6 space-y-4 shadow-sm">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0f6cbd] dark:text-[#4ba3e3]">Section 6</div>
              <h3 className="text-lg font-semibold">Region & Stockist Review</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 italic mt-1">{report.regionReview?.takeaway}</p>
            </div>
            {report.regions?.length > 0 && (
              <EChartBox
                title="Regional Sales & Margin"
                option={buildRegionalChartOption(report.regions, isDark)}
                height={260}
                theme={theme}
              />
            )}
            {renderDataTable(report.regionReview?.headers || [], report.regionReview?.rows || [])}
          </section>
        )}

        {show('schemeReview') && (
          <section className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-6 space-y-3 shadow-sm">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0f6cbd] dark:text-[#4ba3e3]">Section 7</div>
            <h3 className="text-lg font-semibold flex items-center gap-1.5">Scheme Review <HelpTip termKey="scheme_cost" /></h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 italic">{report.schemeReview?.takeaway}</p>
            {renderDataTable(report.schemeReview?.headers || [], report.schemeReview?.rows || [])}
          </section>
        )}

        {show('priorityIssues') && (
          <section className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-6 space-y-3 shadow-sm">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0f6cbd] dark:text-[#4ba3e3]">Section 8</div>
            <h3 className="text-lg font-semibold flex items-center gap-1.5">Priority Issues <HelpTip termKey="severity" /></h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 italic">{report.priorityIssues?.takeaway}</p>
            {renderDataTable(report.priorityIssues?.headers || [], report.priorityIssues?.rows || [])}
          </section>
        )}

        {show('whiteSpace') && (
          <section className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-6 space-y-3 shadow-sm">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0f6cbd] dark:text-[#4ba3e3]">Section 9</div>
            <h3 className="text-lg font-semibold flex items-center gap-1.5">White Space Opportunities <HelpTip termKey="white_space" /></h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 italic">{report.whiteSpace?.takeaway}</p>
            {renderDataTable(report.whiteSpace?.headers || [], report.whiteSpace?.rows || [])}
          </section>
        )}

        {show('actionPlan') && (
          <section className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-6 space-y-3 shadow-sm">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0f6cbd] dark:text-[#4ba3e3]">Section 10</div>
            <h3 className="text-lg font-semibold">Action Plan</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 italic">{report.actionPlan?.takeaway}</p>
            {renderDataTable(report.actionPlan?.headers || [], report.actionPlan?.rows || [])}
          </section>
        )}

        {show('lastActions') && (
          <section className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-6 space-y-3 shadow-sm">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0f6cbd] dark:text-[#4ba3e3]">Section 11</div>
            <h3 className="text-lg font-semibold">Last Period's Actions</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 italic">{report.lastActions?.takeaway}</p>
            {renderDataTable(report.lastActions?.headers || [], report.lastActions?.rows || [])}
          </section>
        )}

        {show('forecast') && (
          <section className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-6 space-y-4 shadow-sm">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0f6cbd] dark:text-[#4ba3e3]">Section 12</div>
              <h3 className="text-lg font-semibold flex items-center gap-1.5">Forecast & Risks <HelpTip termKey="forecast_range" /></h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 italic mt-1">{report.forecast?.takeaway}</p>
            </div>
            {report.forecast?.series?.length > 0 && (
              <EChartBox
                title="Sales Outlook"
                option={buildForecastChartOption(report.forecast.series, isDark)}
                height={240}
                theme={theme}
              />
            )}
            {renderDataTable(report.forecast?.headers || [], report.forecast?.rows || [])}
            <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1 pl-4 list-disc">
              {(report.forecast?.risks || []).map((rk: string, i: number) => (
                <li key={i}>{rk}</li>
              ))}
            </ul>
          </section>
        )}

        {show('appendix') && (
          <section className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-6 space-y-4 shadow-sm">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0f6cbd] dark:text-[#4ba3e3]">Section 13</div>
              <h3 className="text-lg font-semibold">Appendix: Definitions, Checks & Assumptions</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 italic mt-1">{report.appendix?.takeaway}</p>
            </div>
            {renderDataTable(['Term', 'Definition'], report.appendix?.definitions || [])}
            {report.appendix?.discrepancies?.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200">Billing Checks to Review</h4>
                {renderDataTable(['ID', 'Check Rule', 'Severity', 'Item', 'Rows'], report.appendix.discrepancies)}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
