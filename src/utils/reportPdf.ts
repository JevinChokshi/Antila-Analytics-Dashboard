import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as echarts from 'echarts';

export type ReportEdition = 'management' | 'sales' | 'marketing';

export type ReportSectionKey =
  | 'cover'
  | 'summary'
  | 'scorecard'
  | 'bridge'
  | 'productReview'
  | 'regionReview'
  | 'schemeReview'
  | 'priorityIssues'
  | 'whiteSpace'
  | 'actionPlan'
  | 'lastActions'
  | 'forecast'
  | 'appendix';

export const REPORT_SECTIONS: Array<{ key: ReportSectionKey; num: number; title: string; subtitle: string }> = [
  { key: 'cover', num: 1, title: 'Cover Page', subtitle: 'Period, latest bill date, and data-quality status' },
  { key: 'summary', num: 2, title: 'One-Page Summary', subtitle: '5 key numbers, 3 wins, 3 concerns, and decisions needed' },
  { key: 'scorecard', num: 3, title: 'Scorecard', subtitle: 'Month, quarter, and year to date against prior period and target' },
  { key: 'bridge', num: 4, title: 'Why Sales & Profit Changed', subtitle: 'Bridge of volume, rate, product mix, scheme, and cost' },
  { key: 'productReview', num: 5, title: 'Product Review', subtitle: 'Grow, Protect, Fix, and Review portfolio groups' },
  { key: 'regionReview', num: 6, title: 'Region & Stockist Review', subtitle: 'Regional ranking, concentration, lapsed, and new accounts' },
  { key: 'schemeReview', num: 7, title: 'Scheme Review', subtitle: 'Free-goods cost against volume and gross margin' },
  { key: 'priorityIssues', num: 8, title: 'Priority Issues', subtitle: 'Top business issues ranked by value at stake' },
  { key: 'whiteSpace', num: 9, title: 'White Space Opportunities', subtitle: 'Missing stockist coverage and profit potential' },
  { key: 'actionPlan', num: 10, title: 'Action Plan', subtitle: 'Actions, owners, stockists, packs, deadlines, and targets' },
  { key: 'lastActions', num: 11, title: "Last Period's Actions", subtitle: 'Achieved, behind, failed, and recommended next steps' },
  { key: 'forecast', num: 12, title: 'Forecast & Risks', subtitle: 'Outlook, confidence level, and key cautions' },
  { key: 'appendix', num: 13, title: 'Appendix', subtitle: 'Billing checks, definitions, assumptions, and compliance note' },
];

export const EDITION_DEFAULT_SECTIONS: Record<ReportEdition, ReportSectionKey[]> = {
  management: REPORT_SECTIONS.map((s) => s.key),
  sales: ['cover', 'summary', 'scorecard', 'regionReview', 'priorityIssues', 'whiteSpace', 'actionPlan', 'lastActions', 'forecast'],
  marketing: ['cover', 'summary', 'bridge', 'productReview', 'schemeReview', 'whiteSpace', 'actionPlan', 'lastActions'],
};

// Standard PDF Helvetica lacks the rupee symbol and some unicode dashes/arrows
function pdfSafe(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/₹/g, 'Rs. ')
    .replace(/[—–]/g, '-')
    .replace(/→/g, '->')
    .replace(/×/g, 'x')
    .replace(/•/g, '-')
    .replace(/[^\x00-\x7F]/g, '');
}

async function renderChartPng(option: echarts.EChartsOption, width = 760, height = 280): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-9999px';
  container.style.top = '-9999px';
  container.style.width = `${width}px`;
  container.style.height = `${height}px`;
  container.style.background = '#ffffff';
  document.body.appendChild(container);
  try {
    const chart = echarts.init(container, undefined, { renderer: 'canvas' });
    chart.setOption({ ...option, animation: false, backgroundColor: '#ffffff' });
    // Let canvas paint cleanly
    await new Promise((r) => setTimeout(r, 40));
    const dataUrl = chart.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#ffffff' });
    chart.dispose();
    return dataUrl;
  } catch {
    return null;
  } finally {
    container.remove();
  }
}

export function buildMonthlyTrendOption(monthly: any[], dark = false): echarts.EChartsOption {
  const txt = dark ? '#cbd5e1' : '#334155';
  const gridLine = dark ? '#1e293b' : '#e2e8f0';
  return {
    tooltip: { trigger: 'axis' },
    legend: { bottom: 0, textStyle: { color: txt, fontSize: 11 } },
    grid: { top: 28, left: 60, right: 20, bottom: 44 },
    xAxis: {
      type: 'category',
      data: monthly.map((m) => m.label),
      axisLabel: { color: txt, fontSize: 10 },
      axisLine: { lineStyle: { color: gridLine } },
    },
    yAxis: {
      type: 'value',
      axisLabel: {
        color: txt,
        fontSize: 10,
        formatter: (v: number) => (Math.abs(v) >= 1e5 ? `${(v / 1e5).toFixed(1)}L` : `${Math.round(v / 1000)}k`),
      },
      splitLine: { lineStyle: { color: gridLine, type: 'dashed' } },
    },
    series: [
      {
        name: 'Net Sales',
        type: 'bar',
        data: monthly.map((m) => m.netSales),
        itemStyle: { color: '#0f6cbd', borderRadius: [4, 4, 0, 0] },
        barMaxWidth: 34,
      },
      {
        name: 'Gross Profit',
        type: 'line',
        smooth: true,
        data: monthly.map((m) => m.grossProfit),
        itemStyle: { color: '#107c41' },
        lineStyle: { width: 2.5 },
        symbolSize: 6,
      },
    ],
  };
}

export function buildBridgeChartOption(bridgeChart: any[], dark = false): echarts.EChartsOption {
  const txt = dark ? '#cbd5e1' : '#334155';
  const gridLine = dark ? '#1e293b' : '#e2e8f0';
  if (!bridgeChart?.length) return {};
  const names = bridgeChart.map((d) => d.name);
  const helpers: number[] = [];
  const bars: any[] = [];
  let running = 0;
  bridgeChart.forEach((d, idx) => {
    const val = Number(d.value || 0);
    const isTotal = idx === 0 || idx === bridgeChart.length - 1;
    if (isTotal) {
      helpers.push(0);
      bars.push({ value: Math.abs(val), itemStyle: { color: '#0f6cbd', borderRadius: [4, 4, 0, 0] } });
      running = val;
    } else if (val >= 0) {
      helpers.push(Math.max(0, running));
      bars.push({ value: val, itemStyle: { color: '#107c41', borderRadius: [4, 4, 0, 0] } });
      running += val;
    } else {
      running += val;
      helpers.push(Math.max(0, running));
      bars.push({ value: Math.abs(val), itemStyle: { color: '#c4314b', borderRadius: [4, 4, 0, 0] } });
    }
  });
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { top: 24, left: 60, right: 20, bottom: 38 },
    xAxis: { type: 'category', data: names, axisLabel: { color: txt, fontSize: 10, interval: 0 } },
    yAxis: {
      type: 'value',
      axisLabel: {
        color: txt,
        fontSize: 10,
        formatter: (v: number) => (Math.abs(v) >= 1e5 ? `${(v / 1e5).toFixed(1)}L` : `${Math.round(v / 1000)}k`),
      },
      splitLine: { lineStyle: { color: gridLine, type: 'dashed' } },
    },
    series: [
      { name: 'Base', type: 'bar', stack: 'wf', itemStyle: { color: 'transparent' }, data: helpers, silent: true },
      { name: 'Impact', type: 'bar', stack: 'wf', data: bars, barMaxWidth: 38 },
    ],
  };
}

export function buildRegionalChartOption(regions: any[], dark = false): echarts.EChartsOption {
  const txt = dark ? '#cbd5e1' : '#334155';
  const gridLine = dark ? '#1e293b' : '#e2e8f0';
  const top = (regions || []).slice(0, 10);
  return {
    tooltip: { trigger: 'axis' },
    grid: { top: 24, left: 60, right: 50, bottom: 48 },
    xAxis: {
      type: 'category',
      data: top.map((r) => r.region),
      axisLabel: { color: txt, fontSize: 10, rotate: top.length > 6 ? 25 : 0 },
    },
    yAxis: [
      {
        type: 'value',
        name: 'Sales',
        nameTextStyle: { color: txt, fontSize: 10 },
        axisLabel: {
          color: txt,
          fontSize: 10,
          formatter: (v: number) => (Math.abs(v) >= 1e5 ? `${(v / 1e5).toFixed(1)}L` : `${Math.round(v / 1000)}k`),
        },
        splitLine: { lineStyle: { color: gridLine, type: 'dashed' } },
      },
      {
        type: 'value',
        name: 'Margin %',
        nameTextStyle: { color: txt, fontSize: 10 },
        axisLabel: { color: txt, fontSize: 10, formatter: '{value}%' },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: 'Net Sales',
        type: 'bar',
        data: top.map((r) => r.sales),
        itemStyle: { color: '#0f6cbd', borderRadius: [4, 4, 0, 0] },
        barMaxWidth: 32,
      },
      {
        name: 'Margin %',
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        data: top.map((r) => r.marginPct),
        itemStyle: { color: '#d97706' },
        lineStyle: { width: 2 },
      },
    ],
  };
}

export function buildForecastChartOption(series: any[], dark = false): echarts.EChartsOption {
  const txt = dark ? '#cbd5e1' : '#334155';
  const gridLine = dark ? '#1e293b' : '#e2e8f0';
  return {
    tooltip: { trigger: 'axis' },
    legend: { bottom: 0, textStyle: { color: txt, fontSize: 11 } },
    grid: { top: 24, left: 60, right: 20, bottom: 44 },
    xAxis: { type: 'category', data: (series || []).map((s) => s.label), axisLabel: { color: txt, fontSize: 10 } },
    yAxis: {
      type: 'value',
      axisLabel: {
        color: txt,
        fontSize: 10,
        formatter: (v: number) => (Math.abs(v) >= 1e5 ? `${(v / 1e5).toFixed(1)}L` : `${Math.round(v / 1000)}k`),
      },
      splitLine: { lineStyle: { color: gridLine, type: 'dashed' } },
    },
    series: [
      {
        name: 'Actual',
        type: 'line',
        smooth: true,
        data: (series || []).map((s) => (s.isForecast ? null : s.value)),
        itemStyle: { color: '#0f6cbd' },
        lineStyle: { width: 2.5 },
      },
      {
        name: 'Forecast',
        type: 'line',
        smooth: true,
        data: (series || []).map((s) => (s.isForecast ? s.value : null)),
        itemStyle: { color: '#107c41' },
        lineStyle: { width: 2.5, type: 'dashed' },
      },
    ],
  };
}

export async function generateManagementReportPdf(
  report: any,
  edition: ReportEdition,
  selectedKeys: ReportSectionKey[],
): Promise<Blob> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;
  const editionLabel = edition === 'management' ? 'Management Edition' : edition === 'sales' ? 'Sales Edition' : 'Marketing Edition';

  // Pre-render crisp 2D charts
  const trendPng = selectedKeys.includes('summary') && report.monthly?.length
    ? await renderChartPng(buildMonthlyTrendOption(report.monthly, false))
    : null;
  const bridgePng = selectedKeys.includes('bridge') && report.bridge?.chart?.length
    ? await renderChartPng(buildBridgeChartOption(report.bridge.chart, false))
    : null;
  const regionPng = selectedKeys.includes('regionReview') && report.regions?.length
    ? await renderChartPng(buildRegionalChartOption(report.regions, false))
    : null;
  const forecastPng = selectedKeys.includes('forecast') && report.forecast?.series?.length
    ? await renderChartPng(buildForecastChartOption(report.forecast.series, false))
    : null;

  const tocEntries: Array<{ num: number; title: string; rawPage: number }> = [];
  const hasCover = selectedKeys.includes('cover');

  const drawCover = () => {
    doc.setFillColor(15, 108, 189);
    doc.rect(0, 0, pageW, 78, 'F');
    doc.setFillColor(17, 94, 163);
    doc.rect(0, 72, pageW, 6, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('ANTILA LIFESCIENCE', margin, 26);

    doc.setFontSize(26);
    doc.text(pdfSafe(report.cover?.title || 'Monthly Performance & Action Review'), margin, 46);

    doc.setFontSize(12);
    doc.setFont('helvetica', 'normal');
    doc.text(pdfSafe(editionLabel), margin, 58);

    doc.setTextColor(30, 41, 59);
    const cardY = 98;
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, cardY, contentW, 56, 3, 3, 'FD');

    const rows = [
      ['Reporting Period', pdfSafe(report.cover?.period)],
      ['Latest Bill Date', pdfSafe(report.cover?.dataDate)],
      ['Data Quality Status', pdfSafe(report.cover?.dataQualityStatus)],
      ['Edition', editionLabel],
    ];
    let ry = cardY + 13;
    rows.forEach(([k, v]) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(100, 116, 139);
      doc.text(k, margin + 8, ry);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text(v, margin + 56, ry);
      ry += 11;
    });

    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    const takeLines = doc.splitTextToSize(pdfSafe(report.cover?.takeaway), contentW);
    doc.text(takeLines, margin, cardY + 72);

    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafe('All price, discount, and promotional actions require internal compliance review (including DPCO/NPPA and UCPMP).'),
      margin,
      pageH - 18,
    );
  };

  if (hasCover) {
    drawCover();
  }

  let firstSection = !hasCover;
  const startSectionPage = (num: number, title: string, takeaway: string): number => {
    if (!firstSection) doc.addPage();
    firstSection = false;
    const p = doc.getNumberOfPages();
    tocEntries.push({ num, title, rawPage: p });

    let y = 20;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 108, 189);
    doc.text(`SECTION ${num}`, margin, y);
    y += 7;

    doc.setFontSize(16);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafe(title), margin, y);
    y += 5;

    doc.setDrawColor(15, 108, 189);
    doc.setLineWidth(0.6);
    doc.line(margin, y, margin + 28, y);
    y += 6;

    if (takeaway) {
      doc.setFillColor(241, 245, 249);
      const lines = doc.splitTextToSize(pdfSafe(takeaway), contentW - 8);
      const boxH = lines.length * 4.8 + 6;
      doc.roundedRect(margin, y, contentW, boxH, 2, 2, 'F');
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9.5);
      doc.setTextColor(51, 65, 85);
      doc.text(lines, margin + 4, y + 5.5);
      y += boxH + 6;
    }
    return y;
  };

  const addTable = (startY: number, headers: string[], rows: any[][], maxRows = 40) => {
    if (!rows?.length) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(100, 116, 139);
      doc.text('Not enough data for this section.', margin, startY + 4);
      return startY + 12;
    }
    autoTable(doc, {
      startY,
      head: [headers.map(pdfSafe)],
      body: rows.slice(0, maxRows).map((r) => r.map(pdfSafe)),
      margin: { left: margin, right: margin, top: 18, bottom: 18 },
      rowPageBreak: 'avoid',
      styles: { fontSize: 8, cellPadding: 2.5, textColor: [30, 41, 59], lineColor: [226, 232, 240], lineWidth: 0.1 },
      headStyles: { fillColor: [15, 108, 189], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
    return ((doc as any).lastAutoTable?.finalY || startY) + 6;
  };

  if (selectedKeys.includes('summary')) {
    let y = startSectionPage(2, 'One-Page Summary', report.summary?.takeaway || '');
    const kpis: any[] = report.summary?.kpis || [];
    const boxW = (contentW - 8) / 5;
    kpis.slice(0, 5).forEach((kp, idx) => {
      const bx = margin + idx * (boxW + 2);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(bx, y, boxW, 20, 2, 2, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(pdfSafe(kp.label), bx + 2.5, y + 5.5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(pdfSafe(kp.value), bx + 2.5, y + 12.2);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(15, 108, 189);
      doc.text(pdfSafe(kp.change), bx + 2.5, y + 17.2);
    });
    y += 28;

    const addBullets = (heading: string, color: [number, number, number], items: string[]) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(color[0], color[1], color[2]);
      doc.text(heading, margin, y);
      y += 5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(30, 41, 59);
      (items || []).forEach((it) => {
        const lines = doc.splitTextToSize(`- ${pdfSafe(it)}`, contentW - 4);
        doc.text(lines, margin + 2, y);
        y += lines.length * 4.5 + 1.5;
      });
      y += 3;
    };

    addBullets('3 Key Wins', [16, 124, 65], report.summary?.wins);
    addBullets('3 Key Concerns', [196, 49, 75], report.summary?.concerns);
    addBullets('Decisions Needed', [15, 108, 189], report.summary?.decisions);

    if (trendPng && y < pageH - 68) {
      doc.addImage(trendPng, 'PNG', margin, y + 2, contentW, Math.min(62, pageH - y - 20));
    }
  }

  if (selectedKeys.includes('scorecard')) {
    const y = startSectionPage(3, 'Scorecard', report.scorecard?.takeaway || '');
    addTable(y, report.scorecard?.headers || [], report.scorecard?.rows || []);
  }

  if (selectedKeys.includes('bridge')) {
    let y = startSectionPage(4, 'Why Sales & Profit Changed', report.bridge?.takeaway || '');
    if (bridgePng) {
      doc.addImage(bridgePng, 'PNG', margin, y, contentW, 64);
      y += 70;
    }
    addTable(y, report.bridge?.headers || [], report.bridge?.rows || []);
  }

  if (selectedKeys.includes('productReview')) {
    const y = startSectionPage(5, 'Product Review', report.productReview?.takeaway || '');
    addTable(y, report.productReview?.headers || [], report.productReview?.rows || []);
  }

  if (selectedKeys.includes('regionReview')) {
    let y = startSectionPage(6, 'Region & Stockist Review', report.regionReview?.takeaway || '');
    if (regionPng) {
      doc.addImage(regionPng, 'PNG', margin, y, contentW, 62);
      y += 68;
    }
    addTable(y, report.regionReview?.headers || [], report.regionReview?.rows || []);
  }

  if (selectedKeys.includes('schemeReview')) {
    const y = startSectionPage(7, 'Scheme Review', report.schemeReview?.takeaway || '');
    addTable(y, report.schemeReview?.headers || [], report.schemeReview?.rows || []);
  }

  if (selectedKeys.includes('priorityIssues')) {
    const y = startSectionPage(8, 'Priority Issues', report.priorityIssues?.takeaway || '');
    addTable(y, report.priorityIssues?.headers || [], report.priorityIssues?.rows || []);
  }

  if (selectedKeys.includes('whiteSpace')) {
    const y = startSectionPage(9, 'White Space Opportunities', report.whiteSpace?.takeaway || '');
    addTable(y, report.whiteSpace?.headers || [], report.whiteSpace?.rows || []);
  }

  if (selectedKeys.includes('actionPlan')) {
    const y = startSectionPage(10, 'Action Plan', report.actionPlan?.takeaway || '');
    addTable(y, report.actionPlan?.headers || [], report.actionPlan?.rows || []);
  }

  if (selectedKeys.includes('lastActions')) {
    const y = startSectionPage(11, "Last Period's Actions", report.lastActions?.takeaway || '');
    addTable(y, report.lastActions?.headers || [], report.lastActions?.rows || []);
  }

  if (selectedKeys.includes('forecast')) {
    let y = startSectionPage(12, 'Forecast & Risks', report.forecast?.takeaway || '');
    if (forecastPng) {
      doc.addImage(forecastPng, 'PNG', margin, y, contentW, 60);
      y += 66;
    }
    y = addTable(y, report.forecast?.headers || [], report.forecast?.rows || []);
    if (report.forecast?.risks?.length && y < pageH - 35) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text('Key Risks & Cautions', margin, y + 2);
      y += 7;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      report.forecast.risks.forEach((rk: string) => {
        const lines = doc.splitTextToSize(`- ${pdfSafe(rk)}`, contentW - 4);
        doc.text(lines, margin + 2, y);
        y += lines.length * 4.2 + 1.5;
      });
    }
  }

  if (selectedKeys.includes('appendix')) {
    let y = startSectionPage(13, 'Appendix', report.appendix?.takeaway || '');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('Definitions & Assumptions', margin, y);
    y += 4;
    y = addTable(y, ['Term', 'Definition'], report.appendix?.definitions || []);
    if (report.appendix?.discrepancies?.length) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text('Billing Checks to Review', margin, y + 2);
      addTable(y + 5, ['ID', 'Check Rule', 'Severity', 'Item', 'Rows'], report.appendix.discrepancies, 30);
    }
  }

  // Insert Contents page right after Cover (or as page 1 if no cover)
  const tocInsertIdx = hasCover ? 2 : 1;
  doc.insertPage(tocInsertIdx);
  doc.setPage(tocInsertIdx);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text('Contents', margin, 26);
  doc.setDrawColor(15, 108, 189);
  doc.setLineWidth(0.7);
  doc.line(margin, 30, margin + 26, 30);

  doc.setFontSize(10);
  let ty = 44;
  tocEntries.forEach((entry) => {
    const finalPage = entry.rawPage + 1;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    doc.text(`${entry.num}.  ${pdfSafe(entry.title)}`, margin, ty);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 108, 189);
    doc.text(String(finalPage), pageW - margin, ty, { align: 'right' });
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(margin, ty + 2.5, pageW - margin, ty + 2.5);
    ty += 9.5;
  });

  // Add subtle headers and Page X of Y footers across all non-cover pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    if (hasCover && i === 1) continue;
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(pdfSafe(`Antila Lifescience  |  ${editionLabel}`), margin, 10);
    doc.text(`Page ${i} of ${totalPages}`, pageW - margin, pageH - 9, { align: 'right' });
    doc.text(pdfSafe(report.cover?.period || ''), margin, pageH - 9);
  }

  return doc.output('blob');
}
