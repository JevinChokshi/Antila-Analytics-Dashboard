import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { DashboardBundle, SavedStrategyRecord, TrackerFile } from '../types/pharma';
import { formatINR, formatNumber, formatPct } from './format';

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportCsv(headers: string[], rows: Array<Array<string | number | null>>, filename: string) {
  const escape = (v: string | number | null) => {
    const s = v === null || v === undefined ? '' : String(v);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export function exportExcel(
  sheets: Array<{ name: string; headers: string[]; rows: Array<Array<string | number | null>> }>,
  filename: string,
) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const aoa = [s.headers, ...s.rows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  downloadBlob(
    new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`,
  );
}

export function exportTablePdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: Array<Array<string | number | null>>,
  filename: string,
) {
  const doc = new jsPDF({ orientation: headers.length > 6 ? 'landscape' : 'portrait' });
  doc.setFontSize(14);
  doc.text(title, 14, 16);
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(subtitle, 14, 22);
  autoTable(doc, {
    startY: 28,
    head: [headers],
    body: rows.map((r) => r.map((v) => (v === null || v === undefined ? '' : String(v)))),
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [15, 108, 189] },
  });
  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export function buildMonthlyPmtPdfBlob(bundle: DashboardBundle, tracker: TrackerFile): Blob {
  const doc = new jsPDF({ orientation: 'portrait' });
  doc.setFontSize(16);
  doc.text('Antila Lifescience Monthly Report', 14, 18);
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(
    `${bundle.cleaning.fileName}  |  ${bundle.cleaning.fyLabel}  |  ${bundle.cleaning.dateMin} to ${bundle.cleaning.dateMax}`,
    14,
    25,
  );
  doc.text(
    `Clean rows: ${formatNumber(bundle.cleaning.cleanRows)}  |  ANTILA removed: ${formatNumber(bundle.cleaning.antilaRemoved)}  |  Discrepancies: ${bundle.discrepancies.totalEntries}`,
    14,
    30,
  );

  autoTable(doc, {
    startY: 36,
    head: [['Metric', 'Value']],
    body: [
      ['Net Sales (ex-GST)', formatINR(bundle.kpis.netSales, false)],
      ['Billed Value (incl. GST)', formatINR(bundle.kpis.billedValue, false)],
      ['Gross Profit', formatINR(bundle.kpis.grossProfit, false)],
      ['Margin %', formatPct(bundle.kpis.marginPct)],
      ['Paid Qty / Free Qty', `${formatNumber(bundle.kpis.paidQty)} / ${formatNumber(bundle.kpis.freeQty)}`],
      ['Scheme Ratio / Cost', `${formatPct(bundle.kpis.schemeRatioPct)} / ${formatINR(bundle.kpis.schemeCost, false)}`],
      ['Bills / Avg Bill Value', `${formatNumber(bundle.kpis.bills)} / ${formatINR(bundle.kpis.avgBillValue, false)}`],
      ['Active Stockists / Repeat %', `${bundle.kpis.activeStockists} / ${formatPct(bundle.kpis.repeatRatePct)}`],
      ['Active SKUs', String(bundle.kpis.activeSkus)],
    ],
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    headStyles: { fillColor: [15, 108, 189] },
  });

  const y1 = ((doc as any).lastAutoTable?.finalY || 110) + 8;
  doc.setFontSize(12);
  doc.setTextColor(15);
  doc.text('Top Regions', 14, y1);
  autoTable(doc, {
    startY: y1 + 4,
    head: [['Region', 'Sales', 'Profit', 'Margin %', 'Scheme %', 'Stockists']],
    body: bundle.regions.slice(0, 10).map((r) => [
      r.region,
      formatINR(r.sales),
      formatINR(r.grossProfit),
      formatPct(r.marginPct),
      formatPct(r.schemeRatioPct),
      String(r.stockists),
    ]),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [15, 108, 189] },
  });

  const y2 = ((doc as any).lastAutoTable?.finalY || 180) + 8;
  doc.setFontSize(12);
  doc.text(`Priority Issues (${bundle.issueCounts.total})`, 14, y2);
  autoTable(doc, {
    startY: y2 + 4,
    head: [['ID', 'Category', 'Severity', 'Title', 'INR at Stake']],
    body: bundle.issues.slice(0, 12).map((i) => [i.id, i.category, i.severity, i.title, formatINR(i.inrAtStake)]),
    styles: { fontSize: 7.5, cellPadding: 1.8 },
    headStyles: { fillColor: [185, 28, 28] },
  });

  if (tracker.strategies.length > 0) {
    doc.addPage();
    doc.setFontSize(12);
    doc.text('Tracked Strategies', 14, 16);
    autoTable(doc, {
      startY: 22,
      head: [['ID', 'Status', 'Objective', 'Headline']],
      body: tracker.strategies.map((s) => [s.id, s.status, s.objective, s.output.headline_two_lines]),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [14, 122, 77] },
    });
  }

  return doc.output('blob');
}

export function exportMonthlyPmtExcel(bundle: DashboardBundle, tracker: TrackerFile) {
  exportExcel(
    [
      {
        name: 'Summary',
        headers: ['Metric', 'Value'],
        rows: [
          ['File', bundle.cleaning.fileName],
          ['Date Range', `${bundle.cleaning.dateMin} to ${bundle.cleaning.dateMax}`],
          ['Clean Rows', bundle.cleaning.cleanRows],
          ['ANTILA Removed', bundle.cleaning.antilaRemoved],
          ['Net Sales (INR)', bundle.kpis.netSales],
          ['Gross Profit (INR)', bundle.kpis.grossProfit],
          ['Margin %', bundle.kpis.marginPct],
          ['Paid Qty', bundle.kpis.paidQty],
          ['Free Qty', bundle.kpis.freeQty],
          ['Scheme Cost (INR)', bundle.kpis.schemeCost],
          ['Discrepancy Groups', bundle.discrepancies.totalEntries],
        ],
      },
      {
        name: 'Regions',
        headers: ['Region', 'Sales', 'Gross Profit', 'Margin %', 'Qty', 'Free Qty', 'Scheme %', 'Bills', 'Stockists'],
        rows: bundle.regions.map((r) => [r.region, r.sales, r.grossProfit, r.marginPct, r.qty, r.freeQty, r.schemeRatioPct, r.bills, r.stockists]),
      },
      {
        name: 'Products',
        headers: ['SKU', 'ABC', 'XYZ', 'Sales', 'Gross Profit', 'Margin %', 'Qty', 'Free Qty', 'Reach'],
        rows: bundle.products.map((p) => [p.sku, p.abcClass, p.xyzClass, p.sales, p.grossProfit, p.marginPct, p.qty, p.freeQty, p.stockistReach]),
      },
      {
        name: 'Issues',
        headers: ['ID', 'Category', 'Severity', 'Title', 'INR at Stake', 'Summary'],
        rows: bundle.issues.map((i) => [i.id, i.category, i.severity, i.title, i.inrAtStake, i.summary]),
      },
      {
        name: 'WhiteSpace',
        headers: ['ID', 'Region', 'SKU', 'Buyers', 'Never Bought', 'Lapsed', 'Potential Value', 'Potential Profit'],
        rows: bundle.whiteSpace.opportunities.map((w) => [w.id, w.region, w.sku, w.buyingStockists, w.neverBoughtStockists, w.lapsedStockists, w.potentialValue, w.potentialProfit]),
      },
      {
        name: 'Strategies',
        headers: ['ID', 'Status', 'Objective', 'Scope', 'Headline', 'KPI Target'],
        rows: tracker.strategies.map((s) => [s.id, s.status, s.objective, `${s.scopeType}:${s.scopeValue}`, s.output.headline_two_lines, s.output.kpi_target]),
      },
    ],
    `PMT_Report_${bundle.cleaning.dateMax}`,
  );
}

export function exportStrategyPdf(strategy: SavedStrategyRecord) {
  const doc = new jsPDF({ orientation: 'portrait' });
  doc.setFontSize(14);
  doc.text('PMT Strategy Brief', 14, 16);
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(`ID: ${strategy.id}  |  Status: ${strategy.status}  |  Objective: ${strategy.objective}  |  Min Margin: ${strategy.minMarginPct}%`, 14, 22);
  doc.setTextColor(20);
  doc.setFontSize(10);
  doc.text(doc.splitTextToSize(strategy.output.headline_two_lines, 180), 14, 30);

  autoTable(doc, {
    startY: 44,
    head: [['Step', 'Owner', 'Stockist', 'SKU', 'Offer & Qty', 'Deadline']],
    body: strategy.output.action_plan.map((a) => [String(a.step), a.owner, a.stockist, a.sku, a.offer_and_qty, a.deadline]),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [15, 108, 189] },
  });

  const y = ((doc as any).lastAutoTable?.finalY || 110) + 8;
  doc.setFontSize(9);
  doc.text(`KPI Target: ${strategy.output.kpi_target}`, 14, y);
  doc.text(`Weekly Check: ${strategy.output.weekly_check}`, 14, y + 6);
  doc.text(`Stop/Change Rule: ${strategy.output.stop_or_change_rule}`, 14, y + 12);
  doc.setTextColor(140, 70, 0);
  doc.text(doc.splitTextToSize(strategy.output.compliance_note, 180), 14, y + 20);
  doc.save(`Strategy_${strategy.id}.pdf`);
}

export function exportTrackerJson(tracker: TrackerFile) {
  const payload = { ...tracker, exportedAt: new Date().toISOString() };
  downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), `PMT_Tracker_${tracker.currentFy.replace(/\s+/g, '_')}.json`);
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || '');
      resolve(s.includes(',') ? s.split(',')[1] : s);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
