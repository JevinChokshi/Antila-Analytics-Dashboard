import type {
  DashboardBundle,
  DiscrepancyInspection,
  GlobalFilters,
  LineTypeRole,
  RegionCoord,
  SchemeComparison,
  ThresholdSettings,
} from '../types/pharma';

type ProgressCb = (stage: string, pct: number) => void;

interface PendingCall {
  resolve: (val: any) => void;
  reject: (err: Error) => void;
}

class PyodideClient {
  private worker: Worker | null = null;
  private pending = new Map<string, PendingCall>();
  private progressListeners = new Set<ProgressCb>();
  private seq = 0;
  private loadedFileKey: string | null = null;

  private ensureWorker(): Worker {
    if (!this.worker) {
      // Classic worker is required for importScripts inside Pyodide Web Worker
      this.worker = new Worker(new URL('../workers/pyodideWorker.ts', import.meta.url));
      this.worker.onmessage = (event: MessageEvent) => {
        const msg = event.data;
        if (msg.type === 'progress') {
          this.progressListeners.forEach((cb) => cb(msg.stage, msg.pct));
          return;
        }
        if (msg.type === 'response') {
          const entry = this.pending.get(msg.id);
          if (!entry) return;
          this.pending.delete(msg.id);
          if (msg.ok) {
            entry.resolve(msg.result);
          } else {
            entry.reject(new Error(msg.error || 'Could not process your report right now.'));
          }
        }
      };
      this.worker.onerror = (err) => {
        this.pending.forEach((p) => p.reject(new Error(err.message || 'Could not prepare your dashboard.')));
        this.pending.clear();
      };
    }
    return this.worker;
  }

  onProgress(cb: ProgressCb): () => void {
    this.progressListeners.add(cb);
    return () => this.progressListeners.delete(cb);
  }

  private call<T = any>(action: string, payload?: any): Promise<T> {
    const worker = this.ensureWorker();
    const id = `py_${++this.seq}_${Date.now()}`;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ id, action, payload });
    });
  }

  async loadAndClean(
    fileBytes: ArrayBuffer,
    fileName: string,
    fileHash: string,
    settings: {
      thresholds: ThresholdSettings;
      roleMap: Record<string, LineTypeRole>;
      checkRoleMap: Record<string, LineTypeRole>;
      regionCoords: RegionCoord[];
    },
  ): Promise<DashboardBundle> {
    const res = await this.call<DashboardBundle>('load_and_clean', {
      fileBytes,
      fileName,
      fileHash,
      settingsJson: JSON.stringify(settings),
    });
    if ((res as any)?.error) {
      throw new Error((res as any).error);
    }
    this.loadedFileKey = fileHash;
    return res;
  }

  isDataLoaded(fileHash?: string): boolean {
    if (!this.loadedFileKey) return false;
    if (!fileHash) return true;
    return this.loadedFileKey === fileHash;
  }

  async recomputeBundle(
    filters: Partial<GlobalFilters>,
    settings: {
      thresholds: ThresholdSettings;
      regionCoords: RegionCoord[];
    },
  ): Promise<DashboardBundle> {
    return this.call<DashboardBundle>('recompute_bundle', {
      filtersJson: JSON.stringify(filters),
      settingsJson: JSON.stringify(settings),
    });
  }

  async getRegionBills(region: string, limit = 150) {
    return this.call<any[]>('region_bills', { region, limit });
  }

  async getEntity360(entityType: 'product' | 'region', entityName: string) {
    return this.call<any>('entity_360', { entityType, entityName });
  }

  async inspectDiscrepancy(entryId: string): Promise<DiscrepancyInspection> {
    return this.call<DiscrepancyInspection>('inspect_discrepancy', { entryId });
  }

  async searchDirect(query: string, prevPlan?: Record<string, any> | null, cutoffs?: { highPct: number; lowPct: number }) {
    return this.call<any>('search_direct', {
      query,
      prevPlanJson: prevPlan ? JSON.stringify(prevPlan) : null,
      cutoffsJson: JSON.stringify(cutoffs || { highPct: 75, lowPct: 25 }),
    });
  }

  async runQueryBuilder(plan: Record<string, any>) {
    return this.call<any>('query_builder', { plan });
  }

  async executeAiTool(toolName: string, args: Record<string, any>): Promise<string> {
    return this.call<string>('ai_tool', { toolName, args });
  }

  async buildStrategyContext(payload: {
    question: string;
    issueId?: string | null;
    whiteSpaceId?: string | null;
    objective: string;
    minMarginPct: number;
    scopeType: string;
    scopeValue: string;
    timeFrame: string;
  }) {
    return this.call<any>('strategy_context', payload);
  }

  async computeSchemeComparison(params: {
    sku: string;
    currentFreeRatio?: number | null;
    proposedFreeRatio: number;
    baseQty?: number | null;
    proposedPts?: number | null;
  }): Promise<SchemeComparison> {
    return this.call<SchemeComparison>('scheme_compare', params);
  }

  async getAdvancedVisuals(): Promise<any> {
    return this.call<any>('advanced_visuals');
  }

  async getManagementReport(tracker: any, targetInr = 0): Promise<any> {
    return this.call<any>('management_report', {
      trackerJson: JSON.stringify(tracker || {}),
      targetInr: targetInr || 0,
    });
  }
}

export const pyodideClient = new PyodideClient();
