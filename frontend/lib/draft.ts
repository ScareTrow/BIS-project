'use client';
import type { AdKind, ApplicationCategory, LocationPoint } from './api';

/** The create form survives closing, reloading and a lost connection: text in localStorage, photos in IndexedDB. */
export interface Draft {
  kind: AdKind | null;
  step: number;
  category: ApplicationCategory | null;
  description: string;
  location: LocationPoint | null;
  /** Delivery only: where to deliver (B); `location` is where from (A). */
  destination: LocationPoint | null;
  helpers: number;
  urgent: boolean;
  /** Sent with the form; the server saves one ad per token, so a repeated send cannot duplicate it. */
  token: string;
}

const KEY = 'asar.draft';
const DB = 'asar';
const STORE = 'draft-photos';

export function newToken() {
  try { return crypto.randomUUID(); } catch { return `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
}

export function emptyDraft(kind: AdKind | null = null): Draft {
  return { kind, step: kind ? 1 : 0, category: null, description: '', location: null, destination: null, helpers: 1, urgent: false, token: newToken() };
}

export function loadDraft(): Draft | null {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || 'null');
    return value && typeof value === 'object' && typeof value.token === 'string' ? { ...emptyDraft(), ...value } : null;
  } catch { return null; }
}

export function saveDraft(draft: Draft) {
  try { localStorage.setItem(KEY, JSON.stringify(draft)); } catch { /* storage full or blocked */ }
}

export function clearDraft() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  void savePhotos([]);
}

function open(): Promise<IDBDatabase | null> {
  return new Promise(resolve => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const request = indexedDB.open(DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

export async function savePhotos(photos: File[]) {
  const db = await open();
  if (!db) return;
  // Store the bytes, not the File: iOS Safari can lose access to a picked file later.
  let items: { name: string; type: string; data: ArrayBuffer }[];
  try {
    items = await Promise.all(photos.map(async photo => ({ name: photo.name, type: photo.type, data: await photo.arrayBuffer() })));
  } catch { return; }
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(items, 'photos');
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    } catch { resolve(); }
  });
}

export async function loadPhotos(): Promise<File[]> {
  const db = await open();
  if (!db) return [];
  return new Promise(resolve => {
    try {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get('photos');
      request.onsuccess = () => {
        const items = (request.result || []) as { name: string; type: string; data?: ArrayBuffer; blob?: Blob }[];
        resolve(items.filter(item => item.data || item.blob)
          .map(item => new File([(item.data || item.blob)!], item.name, { type: item.type })));
      };
      request.onerror = () => resolve([]);
    } catch { resolve([]); }
  });
}
