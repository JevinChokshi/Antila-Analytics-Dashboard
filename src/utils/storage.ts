import type {
  DashboardBundle,
  SearchResultPayload,
  ThresholdSettings,
  TrackerFile,
} from '../types/pharma';
import { DEFAULT_THRESHOLDS } from '../types/pharma';
import { getCurrentMonthKey } from './format';

const DB_NAME = 'pharma_sales_intelligence_v1';
const DB_VERSION = 1;
const STORE_BUNDLES = 'bundles';
const STORE_SEARCH_CACHE = 'search_cache';
const STORE_META = 'meta';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BUNDLES)) {
        db.createObjectStore(STORE_BUNDLES, { keyPath: 'cacheKey' });
      }
      if (!db.objectStoreNames.contains(STORE_SEARCH_CACHE)) {
        db.createObjectStore(STORE_SEARCH_CACHE, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export interface CachedBundleEntry {
  cacheKey: string;
  fileHash: string;
  settingsHash: string;
  fileName: string;
  savedAt: string;
  bundle: DashboardBundle;
}

export async function saveBundleCache(entry: CachedBundleEntry): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BUNDLES, 'readwrite');
      tx.objectStore(STORE_BUNDLES).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Graceful fallback if IndexedDB quota exceeded or unavailable
  }
}

export async function getBundleCache(cacheKey: string): Promise<CachedBundleEntry | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BUNDLES, 'readonly');
      const req = tx.objectStore(STORE_BUNDLES).get(cacheKey);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function listCachedBundles(): Promise<Array<{ cacheKey: string; fileName: string; fileHash: string; savedAt: string; cleanRows: number }>> {
  try {
    const db = await openDb();
    const all: CachedBundleEntry[] = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BUNDLES, 'readonly');
      const req = tx.objectStore(STORE_BUNDLES).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    return all
      .map((x) => ({
        cacheKey: x.cacheKey,
        fileName: x.fileName,
        fileHash: x.fileHash,
        savedAt: x.savedAt,
        cleanRows: x.bundle?.cleaning?.cleanRows || 0,
      }))
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  } catch {
    return [];
  }
}

export async function deleteBundleCache(cacheKey: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BUNDLES, 'readwrite');
      tx.objectStore(STORE_BUNDLES).delete(cacheKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function getCachedSearchResult(key: string): Promise<SearchResultPayload | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SEARCH_CACHE, 'readonly');
      const req = tx.objectStore(STORE_SEARCH_CACHE).get(key);
      req.onsuccess = () => resolve(req.result?.payload || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function setCachedSearchResult(key: string, payload: SearchResultPayload): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SEARCH_CACHE, 'readwrite');
      tx.objectStore(STORE_SEARCH_CACHE).put({ key, payload, savedAt: new Date().toISOString() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function saveMeta<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function loadMeta<T>(key: string, fallback: T): Promise<T> {
  try {
    const db = await openDb();
    const res = await new Promise<any>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return res && res.value !== undefined ? res.value : fallback;
  } catch {
    return fallback;
  }
}

export function createEmptyTracker(fyLabel = `FY ${new Date().getFullYear()}-${String(new Date().getFullYear() + 1).slice(-2)}`): TrackerFile {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    currentFy: fyLabel,
    strategies: [],
    savedQueryPlans: [],
    issueHistory: [],
    monthlyScorecards: [],
    archivedFys: [],
    aiTokenUsage: { [getCurrentMonthKey()]: 0 },
  };
}

export function loadThresholdsLocal(): ThresholdSettings {
  try {
    const raw = localStorage.getItem('psi_thresholds');
    if (!raw) return DEFAULT_THRESHOLDS;
    return { ...DEFAULT_THRESHOLDS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_THRESHOLDS;
  }
}

export function saveThresholdsLocal(t: ThresholdSettings): void {
  try {
    localStorage.setItem('psi_thresholds', JSON.stringify(t));
  } catch {
    // ignore
  }
}
