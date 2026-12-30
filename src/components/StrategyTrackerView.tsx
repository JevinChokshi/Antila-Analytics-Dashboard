import { useRef } from 'react';
import { AlertTriangle, Download, Upload } from 'lucide-react';
import type { SavedStrategyRecord, TrackerFile } from '../types/pharma';
import { exportTrackerJson } from '../utils/exports';
import { formatINR, formatPct } from '../utils/format';

interface StrategyTrackerViewProps {
  tracker: TrackerFile;
  trackerDirty: boolean;
  onImportTracker: (file: File) => void;
  onMarkExported: () => void;
  onUpdateStrategy: (id: string, patch: Partial<SavedStrategyRecord>) => void;
}

export function StrategyTrackerView({
  tracker,
  trackerDirty,
  onImportTracker,
  onMarkExported,
  onUpdateStrategy,
}: StrategyTrackerViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const issueCounts = tracker.issueHistory.reduce(
    (acc, h) => {
      acc[h.status] = (acc[h.status] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>,
  );

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Strategy Tracker ({tracker.currentFy})
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            All saved strategies, statuses, snapshots, issue history, and saved searches live in your downloadable Tracker file.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportTracker(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" /> Upload Tracker file
          </button>
          <button
            type="button"
            onClick={() => {
              exportTrackerJson(tracker);
              onMarkExported();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Download Tracker file
          </button>
        </div>
      </div>

      {trackerDirty && (
        <div className="rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>You have unsaved tracker changes. Download the Tracker file before closing so you can upload it with next month&apos;s report.</span>
        </div>
      )}

      {/* Issue lifecycle summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        {(['New', 'Persisting', 'Resolved', 'Recurred'] as const).map((st) => (
          <div key={st} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-4">
            <div className="text-slate-500 dark:text-slate-400">{st} issues (history)</div>
            <div className="text-xl font-semibold font-mono tabular-nums mt-1">{issueCounts[st] || 0}</div>
          </div>
        ))}
      </div>

      {/* Strategies table */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Saved & Approved Strategies ({tracker.strategies.length})</h2>
          <span className="text-xs text-slate-500">
            Outcomes compare against baseline; do not assume causation without comparison stockists.
          </span>
        </div>
        {tracker.strategies.length === 0 ? (
          <p className="p-6 text-xs text-slate-500 text-center">
            No strategies saved yet. Generate a strategy in Strategy Builder and click Approve to Tracker.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-[#182334]">
                <tr>
                  <th className="px-3 py-2 text-left">ID / Question</th>
                  <th className="px-3 py-2 text-left">Scope</th>
                  <th className="px-3 py-2 text-left">Owner</th>
                  <th className="px-3 py-2 text-left">Status</th>
                  <th className="px-3 py-2 text-right">Baseline Profit</th>
                  <th className="px-3 py-2 text-left">Notes</th>
                </tr>
              </thead>
              <tbody>
                {tracker.strategies.map((s) => (
                  <tr key={s.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-3 py-2 max-w-xs">
                      <div className="font-mono text-[11px] text-slate-500">{s.id}</div>
                      <div className="font-medium truncate">{s.question}</div>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{s.scopeType}: {s.scopeValue || 'All'}</td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={s.owner}
                        onChange={(e) => onUpdateStrategy(s.id, { owner: e.target.value })}
                        className="w-24 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334]"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <select
                        value={s.status}
                        onChange={(e) => onUpdateStrategy(s.id, { status: e.target.value as any })}
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334]"
                      >
                        {['Draft', 'Approved', 'Too early', 'On track', 'Achieved', 'Behind', 'Failed'].map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatINR(s.baseline.grossProfit)}
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={s.notes}
                        onChange={(e) => onUpdateStrategy(s.id, { notes: e.target.value })}
                        placeholder="Add field update..."
                        className="w-48 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334]"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Monthly scorecards */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold">Monthly Scorecards (deduplicated by month)</h2>
        </div>
        {tracker.monthlyScorecards.length === 0 ? (
          <p className="p-6 text-xs text-slate-500 text-center">Upload a sales report to record monthly scorecards.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-[#182334]">
                <tr>
                  <th className="px-3 py-2 text-left">FY</th>
                  <th className="px-3 py-2 text-left">Month</th>
                  <th className="px-3 py-2 text-right">Net Sales</th>
                  <th className="px-3 py-2 text-right">Gross Profit</th>
                  <th className="px-3 py-2 text-right">Margin %</th>
                  <th className="px-3 py-2 text-right">Open Issues</th>
                  <th className="px-3 py-2 text-right">Approved / Achieved</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums">
                {tracker.monthlyScorecards.map((sc) => (
                  <tr key={sc.month} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-3 py-2 font-sans">{sc.fy}</td>
                    <td className="px-3 py-2">{sc.month}</td>
                    <td className="px-3 py-2 text-right">{formatINR(sc.netSales)}</td>
                    <td className="px-3 py-2 text-right">{formatINR(sc.grossProfit)}</td>
                    <td className="px-3 py-2 text-right">{formatPct(sc.marginPct)}</td>
                    <td className="px-3 py-2 text-right">{sc.openIssues}</td>
                    <td className="px-3 py-2 text-right">{sc.strategiesApproved} / {sc.strategiesAchieved}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
