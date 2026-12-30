import { useState } from 'react';
import { CheckCircle2, FileSpreadsheet, FileText, Moon, RefreshCw, ShieldCheck, Sun } from 'lucide-react';
import type {
  DashboardBundle,
  LineTypeRole,
  ThemeMode,
  ThresholdSettings,
  TokenUsageState,
  TrackerFile,
} from '../types/pharma';
import { exportMonthlyPmtExcel } from '../utils/exports';
import { formatNumber } from '../utils/format';

interface SettingsViewProps {
  bundle: DashboardBundle | null;
  tracker: TrackerFile;
  theme: ThemeMode;
  thresholds: ThresholdSettings;
  tokenUsage: TokenUsageState;
  roleMap: Record<string, LineTypeRole>;
  checkRoleMap: Record<string, LineTypeRole>;
  hasRawFileInMemory: boolean;
  onUpdateRoleMap: (rm: Record<string, LineTypeRole>, cm: Record<string, LineTypeRole>) => void;
  onReprocessWithRoles: () => void;
  onToggleTheme: () => void;
  onUpdateThresholds: (next: ThresholdSettings) => void;
  onOpenReport: () => void;
}

const ROLE_OPTIONS: Array<{ value: LineTypeRole; label: string }> = [
  { value: 'sale', label: 'Regular sale' },
  { value: 'free-only', label: 'Free only' },
  { value: 'gift', label: 'Gift' },
  { value: 'return', label: 'Return' },
  { value: 'sample', label: 'Sample' },
  { value: 'ignore', label: 'Ignore' },
];

export function SettingsView({
  bundle,
  tracker,
  theme,
  thresholds,
  tokenUsage,
  roleMap,
  checkRoleMap,
  hasRawFileInMemory,
  onUpdateRoleMap,
  onReprocessWithRoles,
  onToggleTheme,
  onUpdateThresholds,
  onOpenReport,
}: SettingsViewProps) {
  const [limitDraft, setLimitDraft] = useState(String(thresholds.monthlyTokenLimit));
  const [tolDraft, setTolDraft] = useState(String(thresholds.formulaToleranceInr));
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const pctUsed = Math.min(100, tokenUsage.limit > 0 ? (tokenUsage.used / tokenUsage.limit) * 100 : 0);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Settings
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Manage appearance, data status, monthly AI usage, and report exports.
        </p>
      </div>

      {/* Appearance */}
      <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-5 flex items-center justify-between gap-4 shadow-sm">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Appearance</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Switch between light and dark workspace themes.
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          {theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        </button>
      </div>

      {/* Data Status & Line Type Rules */}
      <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-5 space-y-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0f6cbd] dark:text-[#4ba3e3]" />
              Data status
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Summary of the active monthly sales report and how line labels are counted.
            </p>
          </div>
          {bundle && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full">
              <CheckCircle2 className="w-3.5 h-3.5" /> Ready
            </span>
          )}
        </div>

        {!bundle ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No report uploaded yet. Return to Home to upload your monthly Excel or CSV file.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50/80 dark:bg-slate-800/60 p-3">
                <div className="text-slate-500 dark:text-slate-400">Active file</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate" title={bundle.cleaning.fileName}>
                  {bundle.cleaning.fileName}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50/80 dark:bg-slate-800/60 p-3">
                <div className="text-slate-500 dark:text-slate-400">Date range</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                  {bundle.cleaning.dateMin} – {bundle.cleaning.dateMax}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50/80 dark:bg-slate-800/60 p-3">
                <div className="text-slate-500 dark:text-slate-400">Rows included</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                  {formatNumber(bundle.cleaning.cleanRows)} of {formatNumber(bundle.cleaning.rawRows)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50/80 dark:bg-slate-800/60 p-3">
                <div className="text-slate-500 dark:text-slate-400">ANTILA rows removed</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                  {formatNumber(bundle.cleaning.antilaRemoved)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200/70 dark:border-slate-800 p-3 flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">Formula check flags (tolerance ₹{thresholds.formulaToleranceInr})</span>
                <span className="font-semibold tabular-nums">{formatNumber(bundle.cleaning.formulaMismatchCount)}</span>
              </div>
              <div className="rounded-xl border border-slate-200/70 dark:border-slate-800 p-3 flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">Grouped billing checks</span>
                <span className="font-semibold tabular-nums">{formatNumber(bundle.discrepancies.totalEntries)}</span>
              </div>
            </div>

            {/* Line Type & Data Check roles */}
            {(bundle.cleaning.lineTypesFound.length > 0 || bundle.cleaning.dataChecksFound.length > 0) && (
              <div className="grid md:grid-cols-2 gap-4 pt-2 border-t border-slate-200/60 dark:border-slate-800">
                {bundle.cleaning.lineTypesFound.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">Line types found</div>
                    <div className="space-y-1.5">
                      {bundle.cleaning.lineTypesFound.map((lt) => (
                        <div key={lt.value} className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate text-slate-600 dark:text-slate-300">
                            {lt.value || '(blank)'} <span className="text-slate-400">({formatNumber(lt.count)})</span>
                          </span>
                          <select
                            value={roleMap[lt.value] || lt.defaultRole}
                            onChange={(e) =>
                              onUpdateRoleMap({ ...roleMap, [lt.value]: e.target.value as LineTypeRole }, checkRoleMap)
                            }
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                          >
                            {ROLE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {bundle.cleaning.dataChecksFound.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">Data check labels</div>
                    <div className="space-y-1.5">
                      {bundle.cleaning.dataChecksFound.map((dc) => (
                        <div key={dc.value} className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate text-slate-600 dark:text-slate-300">
                            {dc.value || '(blank)'} <span className="text-slate-400">({formatNumber(dc.count)})</span>
                          </span>
                          <select
                            value={checkRoleMap[dc.value] || dc.defaultRole}
                            onChange={(e) =>
                              onUpdateRoleMap(roleMap, { ...checkRoleMap, [dc.value]: e.target.value as LineTypeRole })
                            }
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                          >
                            {ROLE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                disabled={!hasRawFileInMemory}
                onClick={onReprocessWithRoles}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0f6cbd] hover:bg-[#115ea3] disabled:opacity-50 text-white text-xs font-medium"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Update totals
              </button>
              {!hasRawFileInMemory && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Upload your file again on Home to apply label-role changes.
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* AI usage (kept only inside Settings) */}
      <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-5 space-y-4 shadow-sm">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            AI usage ({tokenUsage.monthKey})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Tracks optional written answers in Global Search and Strategy Builder. All dashboards, charts, and reports continue working even if you reach the monthly limit.
          </p>
        </div>
        <div className="space-y-1.5 text-xs">
          <div className="flex justify-between tabular-nums">
            <span>Used: {formatNumber(tokenUsage.used)} tokens</span>
            <span>Monthly limit: {formatNumber(tokenUsage.limit)} tokens ({pctUsed.toFixed(1)}%)</span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all ${pctUsed >= 95 ? 'bg-red-600' : pctUsed >= 75 ? 'bg-amber-500' : 'bg-[#0f6cbd]'}`}
              style={{ width: `${pctUsed}%` }}
            />
          </div>
          <div className="text-slate-500 dark:text-slate-400">
            Last request: {formatNumber(tokenUsage.lastRequest)} tokens
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3 text-xs pt-2 border-t border-slate-200/60 dark:border-slate-800">
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Monthly limit</label>
            <input
              type="number"
              value={limitDraft}
              onChange={(e) => setLimitDraft(e.target.value)}
              className="w-40 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 tabular-nums"
            />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Amount check tolerance (₹)</label>
            <input
              type="number"
              step="0.5"
              value={tolDraft}
              onChange={(e) => setTolDraft(e.target.value)}
              className="w-28 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 tabular-nums"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              onUpdateThresholds({
                ...thresholds,
                monthlyTokenLimit: Math.max(1000, Number(limitDraft) || 250000),
                formulaToleranceInr: Math.max(0, Number(tolDraft) || 1),
              });
              setSavedMsg('Settings saved.');
              setTimeout(() => setSavedMsg(null), 2500);
            }}
            className="px-4 py-1.5 rounded-xl bg-[#0f6cbd] hover:bg-[#115ea3] text-white font-medium"
          >
            Save settings
          </button>
          {savedMsg && <span className="text-emerald-600 dark:text-emerald-400 font-medium">{savedMsg}</span>}
        </div>
      </div>

      {/* Exports shortcut */}
      <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 backdrop-blur-xl p-5 space-y-3 shadow-sm">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Reports & Exports</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Preview the full 13-section review report, download a formatted PDF, or export raw summary sheets to Excel.
          </p>
        </div>
        {!bundle ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">Upload a sales report first to export summaries.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenReport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-[#0f6cbd] hover:bg-[#115ea3] text-white"
            >
              <FileText className="w-3.5 h-3.5" /> Open Management Report
            </button>
            <button
              type="button"
              onClick={() => exportMonthlyPmtExcel(bundle, tracker)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Download Excel workbook
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
