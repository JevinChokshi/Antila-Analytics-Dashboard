import type { DashboardBundle, IssueItem, SavedStrategyRecord, TrackerFile } from '../types/pharma';

/**
 * Pure Tracker File lifecycle logic (no database; JSON import/export).
 * - Deduplicates re-uploaded months
 * - Starts new FY in April carrying open items forward
 * - Evaluates issue states (New, Persisting, Resolved, Recurred)
 * - Evaluates strategy outcomes (Achieved, On track, Behind, Failed, Too early)
 */
export function reconcileTrackerWithBundle(
  prevTracker: TrackerFile,
  bundle: DashboardBundle,
): { tracker: TrackerFile; updatedIssues: IssueItem[]; fyRolledOver: boolean } {
  const monthKey = bundle.cleaning.dateMax.slice(0, 7);
  const newFy = bundle.cleaning.fyLabel;
  let fyRolledOver = false;

  const next: TrackerFile = {
    ...prevTracker,
    exportedAt: prevTracker.exportedAt,
    strategies: prevTracker.strategies.map((s) => ({ ...s, monthlySnapshots: [...s.monthlySnapshots] })),
    savedQueryPlans: [...prevTracker.savedQueryPlans],
    issueHistory: [...prevTracker.issueHistory],
    monthlyScorecards: [...prevTracker.monthlyScorecards],
    archivedFys: [...prevTracker.archivedFys],
    aiTokenUsage: { ...prevTracker.aiTokenUsage },
  };

  // April FY rollover: carry forward open strategies
  if (prevTracker.currentFy && prevTracker.currentFy !== newFy) {
    const openCount = next.strategies.filter((s) => s.approved && !['Achieved', 'Failed'].includes(s.status)).length;
    next.archivedFys.push({
      fy: prevTracker.currentFy,
      closedAt: new Date().toISOString(),
      openStrategiesCount: openCount,
    });
    next.currentFy = newFy;
    fyRolledOver = true;
  } else {
    next.currentFy = newFy;
  }

  // Reconcile issues (deduplicated per month + issueId)
  const prevIssueStates = new Map<string, string[]>();
  for (const h of prevTracker.issueHistory) {
    if (h.month === monthKey) continue; // avoid duplicating re-uploaded month
    const list = prevIssueStates.get(h.issueId) || [];
    list.push(h.status);
    prevIssueStates.set(h.issueId, list);
  }

  const currentIssueIds = new Set(bundle.issues.map((i) => i.id));
  const updatedIssues: IssueItem[] = bundle.issues.map((it) => {
    const past = prevIssueStates.get(it.id) || [];
    let status: 'New' | 'Persisting' | 'Resolved' | 'Recurred' = 'New';
    if (past.length > 0) {
      status = past[past.length - 1] === 'Resolved' ? 'Recurred' : 'Persisting';
    }
    return { ...it, trackerStatus: status };
  });

  // Remove old entries for this exact month before inserting fresh snapshot (no duplicate history)
  next.issueHistory = next.issueHistory.filter((h) => h.month !== monthKey);
  for (const it of updatedIssues) {
    next.issueHistory.push({
      issueId: it.id,
      month: monthKey,
      status: it.trackerStatus || 'New',
      severity: it.severity,
      inrAtStake: it.inrAtStake,
      title: it.title,
    });
  }
  // Mark previously seen issues absent from current bundle as Resolved
  prevIssueStates.forEach((past, id) => {
    if (!currentIssueIds.has(id) && past[past.length - 1] !== 'Resolved') {
      next.issueHistory.push({
        issueId: id,
        month: monthKey,
        status: 'Resolved',
        severity: 'Low',
        inrAtStake: 0,
        title: id,
      });
    }
  });

  // Reconcile approved strategies
  let achievedCount = 0;
  next.strategies = next.strategies.map((s) => {
    if (!s.approved) return s;

    // Locate current KPI for strategy scope
    let currSales = bundle.kpis.netSales;
    let currProfit = bundle.kpis.grossProfit;
    let currMargin = bundle.kpis.marginPct;
    let currQty = bundle.kpis.paidQty;

    if (s.scopeType === 'region' && s.scopeValue) {
      const reg = bundle.regions.find((r) => r.region.toLowerCase() === s.scopeValue.toLowerCase());
      if (reg) {
        currSales = reg.sales;
        currProfit = reg.grossProfit;
        currMargin = reg.marginPct;
        currQty = reg.qty;
      }
    } else if (s.scopeType === 'product' && s.scopeValue) {
      const pr = bundle.products.find((p) => p.sku.toLowerCase() === s.scopeValue.toLowerCase() || p.product.toLowerCase() === s.scopeValue.toLowerCase());
      if (pr) {
        currSales = pr.sales;
        currProfit = pr.grossProfit;
        currMargin = pr.marginPct;
        currQty = pr.qty;
      }
    }

    const baseVal =
      s.objective === 'sales' ? s.baseline.sales : s.objective === 'qty' ? s.baseline.qty : s.baseline.grossProfit;
    const currVal =
      s.objective === 'sales' ? currSales : s.objective === 'qty' ? currQty : currProfit;

    let newStatus: SavedStrategyRecord['status'] = s.status;
    if (s.baseline.month === monthKey) {
      newStatus = 'Too early';
    } else if (baseVal > 0) {
      const changePct = ((currVal - baseVal) / baseVal) * 100;
      if (changePct >= 8) newStatus = 'Achieved';
      else if (changePct >= 2) newStatus = 'On track';
      else if (changePct >= -2) newStatus = 'Behind';
      else newStatus = 'Failed';
    } else {
      newStatus = 'Too early';
    }

    if (newStatus === 'Achieved') achievedCount += 1;

    const snapshots = s.monthlySnapshots.filter((sn) => sn.month !== monthKey);
    snapshots.push({
      month: monthKey,
      sales: currSales,
      grossProfit: currProfit,
      marginPct: currMargin,
      qty: currQty,
      status: newStatus,
    });

    return {
      ...s,
      status: newStatus,
      monthlySnapshots: snapshots,
      updatedAt: new Date().toISOString(),
    };
  });

  // Upsert monthly scorecard without duplicating re-uploaded months
  next.monthlyScorecards = next.monthlyScorecards.filter((sc) => sc.month !== monthKey);
  next.monthlyScorecards.push({
    fy: newFy,
    month: monthKey,
    dataHash: bundle.cleaning.fileHash,
    netSales: bundle.kpis.netSales,
    grossProfit: bundle.kpis.grossProfit,
    marginPct: bundle.kpis.marginPct,
    openIssues: bundle.issueCounts.total,
    strategiesApproved: next.strategies.filter((s) => s.approved).length,
    strategiesAchieved: achievedCount,
  });
  next.monthlyScorecards.sort((a, b) => a.month.localeCompare(b.month));

  return { tracker: next, updatedIssues, fyRolledOver };
}
