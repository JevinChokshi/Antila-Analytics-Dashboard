import { useMemo, useState } from 'react';
import { Eye, X } from 'lucide-react';
import type { DashboardBundle, DiscrepancyEntry, DiscrepancyInspection } from '../types/pharma';
import { pyodideClient } from '../lib/pyodideClient';
import { exportCsv } from '../utils/exports';
import { DataTable, type TableColumn } from './DataTable';

interface DiscrepancyViewProps {
  bundle: DashboardBundle;
}

export function DiscrepancyView({ bundle }: DiscrepancyViewProps) {
  const [ruleFilter, setRuleFilter] = useState<string>('ALL');
  const [inspection, setInspection] = useState<DiscrepancyInspection | null>(null);
  const [loadingInspect, setLoadingInspect] = useState(false);

  const rules = useMemo(() => Object.keys(bundle.discrepancies.byRule).sort(), [bundle.discrepancies.byRule]);

  const filtered = useMemo(
    () =>
      ruleFilter === 'ALL'
        ? bundle.discrepancies.entries
        : bundle.discrepancies.entries.filter((e) => e.rule === ruleFilter),
    [bundle.discrepancies.entries, ruleFilter],
  );

  const handleInspect = async (entry: DiscrepancyEntry) => {
    setLoadingInspect(true);
    try {
      const res = await pyodideClient.inspectDiscrepancy(entry.id);
      if (!(res as any)?.error) setInspection(res);
    } finally {
      setLoadingInspect(false);
    }
  };

  const cols: TableColumn<DiscrepancyEntry>[] = [
    { key: 'id', label: 'ID' },
    { key: 'rule', label: 'Rule' },
    {
      key: 'severity',
      label: 'Severity',
      render: (e) => (
        <span
          className={
            e.severity === 'High'
              ? 'text-red-700 dark:text-red-400 font-semibold'
              : e.severity === 'Medium'
                ? 'text-amber-700 dark:text-amber-400 font-semibold'
                : 'text-slate-600 dark:text-slate-400'
          }
        >
          {e.severity}
        </span>
      ),
    },
    { key: 'entityKey', label: 'Entity / Group' },
    { key: 'summary', label: 'Explanation' },
    { key: 'affectedRows', label: 'Rows', numeric: true },
    { key: 'valueRange', label: 'Observed Range' },
    {
      key: 'inspect',
      label: 'Inspect',
      render: (e) => (
        <button
          type="button"
          onClick={(ev) => {
            ev.stopPropagation();
            handleInspect(e);
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#0f6cbd] dark:text-[#4ba3e3]"
        >
          <Eye className="w-3.5 h-3.5" /> Inspect
        </button>
      ),
      exportValue: () => '',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Billing Checks
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          {bundle.discrepancies.totalEntries} grouped check entries · Skipped {bundle.discrepancies.skippedGiftRows} Gift/Gifts row(s) (skipped in Billing Checks only).
        </p>
      </div>

      {/* Rule filter buttons */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setRuleFilter('ALL')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
            ruleFilter === 'ALL'
              ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-transparent'
              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
          }`}
        >
          All checks ({bundle.discrepancies.totalEntries})
        </button>
        {rules.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRuleFilter(r)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
              ruleFilter === r
                ? 'bg-[#0f6cbd] text-white border-transparent'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {r} ({bundle.discrepancies.byRule[r]})
          </button>
        ))}
      </div>

      <DataTable
        title="Grouped Billing Checks"
        rows={filtered}
        columns={cols}
        pageSize={25}
        exportFilename="billing_checks"
        onRowClick={handleInspect}
      />

      {loadingInspect && (
        <p className="text-xs text-slate-500">Loading source Excel rows...</p>
      )}

      {/* Inspect modal showing ALL rows causing the discrepancy with highlighted conflict cells */}
      {inspection && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Inspect discrepancy source rows"
        >
          <div className="w-full max-w-6xl max-h-[90vh] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] shadow-xl flex flex-col overflow-hidden">
            <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {inspection.entry.id} · {inspection.entry.rule} · {inspection.entry.severity}
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {inspection.entry.summary}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportCsv(
                      ['Excel Row', 'Group', ...inspection.headers],
                      inspection.rows.map((r) => [r.excelRow, r.groupTag, ...r.cells]),
                      `discrepancy_${inspection.entry.id}`,
                    )
                  }
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Download rows CSV
                </button>
                <button
                  type="button"
                  onClick={() => setInspection(null)}
                  aria-label="Close inspection dialog"
                  className="p-1.5 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="overflow-auto flex-1">
              <table className="w-full text-[11px] border-collapse">
                <thead className="sticky top-0 bg-slate-100 dark:bg-[#182334]">
                  <tr>
                    <th className="px-2.5 py-2 text-left font-semibold whitespace-nowrap border-b border-slate-200 dark:border-slate-700">
                      Excel Row
                    </th>
                    <th className="px-2.5 py-2 text-left font-semibold whitespace-nowrap border-b border-slate-200 dark:border-slate-700">
                      Group
                    </th>
                    {inspection.headers.map((h) => (
                      <th
                        key={h}
                        className={`px-2.5 py-2 text-left font-semibold whitespace-nowrap border-b border-slate-200 dark:border-slate-700 ${
                          inspection.entry.conflictColumns.includes(h)
                            ? 'text-red-700 dark:text-red-400'
                            : ''
                        }`}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {inspection.rows.map((r) => (
                    <tr key={r.excelRow} className="border-b border-slate-100 dark:border-slate-800/70">
                      <td className="px-2.5 py-1.5 font-mono font-semibold text-slate-700 dark:text-slate-300">
                        {r.excelRow}
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap text-slate-500">
                        {r.groupTag}
                      </td>
                      {r.cells.map((cell, ci) => {
                        const colName = inspection.headers[ci];
                        const isConflict = r.conflictCols.includes(colName);
                        return (
                          <td
                            key={ci}
                            className={`px-2.5 py-1.5 whitespace-nowrap font-mono tabular-nums ${
                              isConflict
                                ? 'bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300 font-semibold'
                                : ''
                            }`}
                          >
                            {cell === null || cell === undefined ? '' : String(cell)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
