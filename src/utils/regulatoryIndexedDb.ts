// Persistent browser IndexedDB vault for regulatory laws & versioned rule-pack snapshots.
// Removes the ~5MB localStorage ceiling while falling back gracefully in Node/Vitest or restricted browsers.

import { CustomsLawRule } from '../types/tradeflow';
import { VerifiedRulePackSnapshot } from './regulatoryDiffEngine';
import { SanctionsSnapshot } from './sanctionsScreening';

const DB_NAME = 'tradeflow_regulatory_vault_v1';
const DB_VERSION = 2;
const LAWS_STORE = 'active_laws';
const SNAPSHOTS_STORE = 'snapshots';
const SANCTIONS_STORE = 'sanctions_vault';
const LAWS_RECORD_KEY = 'current';
const SANCTIONS_RECORD_KEY = 'active_sanctions';

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(LAWS_STORE)) {
        db.createObjectStore(LAWS_STORE);
      }
      if (!db.objectStoreNames.contains(SNAPSHOTS_STORE)) {
        db.createObjectStore(SNAPSHOTS_STORE, { keyPath: 'version' });
      }
      if (!db.objectStoreNames.contains(SANCTIONS_STORE)) {
        db.createObjectStore(SANCTIONS_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB vault'));
  });
}

export async function saveLawsToVault(laws: CustomsLawRule[]): Promise<boolean> {
  if (!hasIndexedDb()) return false;
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(LAWS_STORE, 'readwrite');
      tx.objectStore(LAWS_STORE).put(
        { updatedAt: new Date().toISOString(), laws },
        LAWS_RECORD_KEY
      );
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function loadLawsFromVault(): Promise<CustomsLawRule[] | null> {
  if (!hasIndexedDb()) return null;
  try {
    const db = await openVaultDb();
    const record = await new Promise<{ laws?: CustomsLawRule[] } | undefined>((resolve, reject) => {
      const tx = db.transaction(LAWS_STORE, 'readonly');
      const req = tx.objectStore(LAWS_STORE).get(LAWS_RECORD_KEY);
      req.onsuccess = () => resolve(req.result as { laws?: CustomsLawRule[] } | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return Array.isArray(record?.laws) && record!.laws.length > 0 ? record!.laws : null;
  } catch {
    return null;
  }
}

export async function saveSnapshotToVault(snapshot: VerifiedRulePackSnapshot): Promise<boolean> {
  if (!hasIndexedDb()) return false;
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SNAPSHOTS_STORE, 'readwrite');
      tx.objectStore(SNAPSHOTS_STORE).put(snapshot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function listSnapshotsFromVault(): Promise<VerifiedRulePackSnapshot[]> {
  if (!hasIndexedDb()) return [];
  try {
    const db = await openVaultDb();
    const items = await new Promise<VerifiedRulePackSnapshot[]>((resolve, reject) => {
      const tx = db.transaction(SNAPSHOTS_STORE, 'readonly');
      const req = tx.objectStore(SNAPSHOTS_STORE).getAll();
      req.onsuccess = () => resolve((req.result as VerifiedRulePackSnapshot[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => (b.exportedAt || '').localeCompare(a.exportedAt || ''));
  } catch {
    return [];
  }
}

export async function saveSanctionsToVault(snapshot: SanctionsSnapshot): Promise<boolean> {
  if (!hasIndexedDb()) return false;
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SANCTIONS_STORE, 'readwrite');
      tx.objectStore(SANCTIONS_STORE).put(snapshot, SANCTIONS_RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function loadSanctionsFromVault(): Promise<SanctionsSnapshot | null> {
  if (!hasIndexedDb()) return null;
  try {
    const db = await openVaultDb();
    const record = await new Promise<SanctionsSnapshot | undefined>((resolve, reject) => {
      const tx = db.transaction(SANCTIONS_STORE, 'readonly');
      const req = tx.objectStore(SANCTIONS_STORE).get(SANCTIONS_RECORD_KEY);
      req.onsuccess = () => resolve(req.result as SanctionsSnapshot | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record && Array.isArray(record.entries) ? record : null;
  } catch {
    return null;
  }
}
