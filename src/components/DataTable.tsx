import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, FileSpreadsheet, FileText, Search } from 'lucide-react';
import { exportCsv, exportExcel, exportTablePdf } from '../utils/exports';

export interface TableColumn<T> {
  key: string;
  label: string;
  align?: 'left' | 'right';
  numeric?: boolean;
  render?: (row: T) => React.ReactNode;
  exportValue?: (row: T) => string | number | null;
}

interface DataTableProps<T extends Record<string, any>> {
  title?: string;
  rows: T[];
  columns: TableColumn<T>[];
  pageSize?: number;
  searchPlaceholder?: string;
  exportFilename?: string;
  onRowClick?: (row: T) => void;
  emptyText?: string;
  defaultSortKey?: string;
  defaultSortDir?: 'asc' | 'desc';
  extraHeader?: React.ReactNode;
}

export function DataTable<T extends Record<string, any>>({
  title,
  rows,
  columns,
  pageSize = 20,
  searchPlaceholder = 'Filter rows...',
  exportFilename = 'export',
  onRowClick,
  emptyText = 'No rows match the current filter.',
  defaultSortKey,
  defaultSortDir = 'desc',
  extraHeader,
}: DataTableProps<T>) {
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<string>(defaultSortKey || '');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(defaultSortDir);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = q
      ? rows.filter((r) =>
          columns.some((c) => {
            const v = r[c.key];
            return v !== null && v !== undefined && String(v).toLowerCase().includes(q);
          }),
        )
      : rows;
    if (sortKey) {
      list = [...list].sort((a, b) => {
        const av = a[sortKey];
        const bv = b[sortKey];
        if (av === bv) return 0;
        if (av === null || av === undefined) return 1;
        if (bv === null || bv === undefined) return -1;
        if (typeof av === 'number' && typeof bv === 'number') {
          return sortDir === 'asc' ? av - bv : bv - av;
        }
        return sortDir === 'asc'
          ? String(av).localeCompare(String(bv))
          : String(bv).localeCompare(String(av));
      });
    }
    return list;
  }, [rows, search, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const slice = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const getExportData = () => {
    const headers = columns.map((c) => c.label);
    const dataRows = filtered.map((r) =>
      columns.map((c) => (c.exportValue ? c.exportValue(r) : (r[c.key] ?? null))),
    );
    return { headers, dataRows };
  };

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3 min-w-0">
          {title && (
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {title}
            </h3>
          )}
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
            {filtered.length.toLocaleString('en-IN')} rows
          </span>
          {extraHeader}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="pl-8 pr-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0f6cbd] w-44 sm:w-52"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              const { headers, dataRows } = getExportData();
              exportCsv(headers, dataRows, exportFilename);
            }}
            title="Download CSV"
            aria-label="Download CSV"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => {
              const { headers, dataRows } = getExportData();
              exportExcel([{ name: title || 'Data', headers, rows: dataRows }], exportFilename);
            }}
            title="Download Excel"
            aria-label="Download Excel"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={() => {
              const { headers, dataRows } = getExportData();
              exportTablePdf(title || 'Report Table', `${filtered.length} rows`, headers, dataRows.slice(0, 500), exportFilename);
            }}
            title="Download PDF"
            aria-label="Download PDF"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50 dark:bg-[#182334] border-b border-slate-200 dark:border-slate-800">
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={`px-3 py-2.5 font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap ${
                    c.align === 'right' || c.numeric ? 'text-right' : 'text-left'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSort(c.key)}
                    className={`inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white ${
                      c.align === 'right' || c.numeric ? 'flex-row-reverse' : ''
                    }`}
                  >
                    <span>{c.label}</span>
                    {sortKey === c.key &&
                      (sortDir === 'asc' ? (
                        <ArrowUp className="w-3 h-3 shrink-0" />
                      ) : (
                        <ArrowDown className="w-3 h-3 shrink-0" />
                      ))}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-8 text-center text-slate-500 dark:text-slate-400"
                >
                  {emptyText}
                </td>
              </tr>
            ) : (
              slice.map((row, idx) => (
                <tr
                  key={idx}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`border-b border-slate-100 dark:border-slate-800/70 transition-colors ${
                    onRowClick
                      ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                  }`}
                >
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={`px-3 py-2 whitespace-nowrap ${
                        c.align === 'right' || c.numeric
                          ? 'text-right tabular-nums font-mono'
                          : 'text-left'
                      } text-slate-800 dark:text-slate-200`}
                    >
                      {c.render ? c.render(row) : String(row[c.key] ?? '—')}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
          <span className="tabular-nums">
            Page {safePage} of {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page"
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
