/// <reference lib="webworker" />

// Pinned Pyodide version for deterministic execution
const PYODIDE_VERSION = '0.27.5';
const PYODIDE_BASE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

interface WorkerRequest {
  id: string;
  action:
    | 'init'
    | 'load_and_clean'
    | 'recompute_bundle'
    | 'region_bills'
    | 'entity_360'
    | 'inspect_discrepancy'
    | 'search_direct'
    | 'query_builder'
    | 'ai_tool'
    | 'strategy_context'
    | 'scheme_compare'
    | 'advanced_visuals'
    | 'management_report';
  payload?: any;
}

let pyodide: any = null;
let initPromise: Promise<void> | null = null;

function postProgress(stage: string, pct: number) {
  self.postMessage({ type: 'progress', stage, pct });
}

async function ensurePyodideLoaded() {
  if (pyodide) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    postProgress('Preparing your dashboard', 18);
    const scriptUrl = `${PYODIDE_BASE_URL}pyodide.js`;
    (self as any).importScripts(scriptUrl);

    pyodide = await (self as any).loadPyodide({ indexURL: PYODIDE_BASE_URL });
    postProgress('Preparing your dashboard', 42);
    await pyodide.loadPackage(['numpy', 'pandas', 'scipy', 'scikit-learn', 'statsmodels', 'micropip']);

    postProgress('Preparing your dashboard', 66);
    await pyodide.runPythonAsync(`
import micropip
try:
    import openpyxl
except ImportError:
    await micropip.install('openpyxl')
`);

    postProgress('Preparing your dashboard', 82);
    const engineRes = await fetch('/python/engine.py');
    if (!engineRes.ok) {
      throw new Error('Could not prepare the workspace. Please refresh and try again.');
    }
    const engineCode = await engineRes.text();
    pyodide.runPython(engineCode);
    postProgress('Preparing your dashboard', 88);
  })();

  try {
    await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, action, payload } = event.data;
  try {
    await ensurePyodideLoaded();

    let result: any = null;

    if (action === 'init') {
      result = { ready: true, version: PYODIDE_VERSION };
    } else if (action === 'load_and_clean') {
      postProgress('Preparing your dashboard', 92);
      const { fileBytes, fileName, fileHash, settingsJson } = payload;
      pyodide.globals.set('_arg_bytes', new Uint8Array(fileBytes));
      pyodide.globals.set('_arg_name', fileName);
      pyodide.globals.set('_arg_hash', fileHash);
      pyodide.globals.set('_arg_settings', settingsJson || '{}');
      const outJson = pyodide.runPython(`load_and_clean(_arg_bytes, _arg_name, _arg_hash, _arg_settings)`);
      result = JSON.parse(outJson);
      postProgress('Preparing your dashboard', 100);
    } else if (action === 'recompute_bundle') {
      const { filtersJson, settingsJson } = payload;
      pyodide.globals.set('_arg_filters', filtersJson || '{}');
      pyodide.globals.set('_arg_settings', settingsJson || '{}');
      const outJson = pyodide.runPython(`_dumps_safe(build_dashboard_bundle(_arg_filters, _arg_settings))`);
      result = JSON.parse(outJson);
    } else if (action === 'region_bills') {
      pyodide.globals.set('_arg_region', payload.region);
      pyodide.globals.set('_arg_limit', payload.limit || 150);
      result = JSON.parse(pyodide.runPython(`get_region_bills(_arg_region, _arg_limit)`));
    } else if (action === 'entity_360') {
      pyodide.globals.set('_arg_etype', payload.entityType);
      pyodide.globals.set('_arg_ename', payload.entityName);
      result = JSON.parse(pyodide.runPython(`get_entity_360(_arg_etype, _arg_ename)`));
    } else if (action === 'inspect_discrepancy') {
      pyodide.globals.set('_arg_did', payload.entryId);
      result = JSON.parse(pyodide.runPython(`inspect_discrepancy(_arg_did)`));
    } else if (action === 'search_direct') {
      pyodide.globals.set('_arg_q', payload.query);
      pyodide.globals.set('_arg_prev', payload.prevPlanJson || null);
      pyodide.globals.set('_arg_cutoffs', payload.cutoffsJson || '{}');
      result = JSON.parse(pyodide.runPython(`parse_and_run_search(_arg_q, _arg_prev, _arg_cutoffs)`));
    } else if (action === 'query_builder') {
      pyodide.globals.set('_arg_plan', JSON.stringify(payload.plan));
      result = JSON.parse(pyodide.runPython(`run_query_builder(_arg_plan)`));
    } else if (action === 'ai_tool') {
      pyodide.globals.set('_arg_tname', payload.toolName);
      pyodide.globals.set('_arg_targs', JSON.stringify(payload.args || {}));
      result = pyodide.runPython(`run_tool(_arg_tname, _arg_targs)`);
    } else if (action === 'strategy_context') {
      pyodide.globals.set('_arg_sp', JSON.stringify(payload));
      result = JSON.parse(pyodide.runPython(`build_strategy_context(_arg_sp)`));
    } else if (action === 'scheme_compare') {
      pyodide.globals.set('_arg_sku', payload.sku);
      pyodide.globals.set('_arg_cf', payload.currentFreeRatio ?? null);
      pyodide.globals.set('_arg_pf', payload.proposedFreeRatio ?? 0);
      pyodide.globals.set('_arg_bq', payload.baseQty ?? null);
      pyodide.globals.set('_arg_ppts', payload.proposedPts ?? null);
      result = JSON.parse(
        pyodide.runPython(`compute_scheme_comparison(_arg_sku, _arg_cf, _arg_pf, _arg_bq, _arg_ppts)`),
      );
    } else if (action === 'advanced_visuals') {
      result = JSON.parse(pyodide.runPython(`get_advanced_visuals()`));
    } else if (action === 'management_report') {
      pyodide.globals.set('_arg_tracker', payload.trackerJson || '{}');
      pyodide.globals.set('_arg_target', payload.targetInr || 0);
      result = JSON.parse(pyodide.runPython(`get_management_report(_arg_tracker, _arg_target)`));
    } else {
      throw new Error('Request could not be completed. Please try again.');
    }

    self.postMessage({ type: 'response', id, ok: true, result });
  } catch (err: any) {
    self.postMessage({
      type: 'response',
      id,
      ok: false,
      error: err?.message || String(err),
    });
  }
};
