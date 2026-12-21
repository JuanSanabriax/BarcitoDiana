import { useEffect, useState } from 'react';
import {
  deleteMediaFromFirestore,
  loadMediaFromFirestore,
  saveMediaToFirestore,
} from './firebaseClient';
import type { MediaAsset } from '../types/domain';

const DB_NAME = 'barcito_media_db';
const STORE_NAME = 'media';

const memoryCache = new Map<string, string>();
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const fn of listeners) fn();
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Error abriendo IndexedDB'));
    } catch (err) {
      reject(err instanceof Error ? err : new Error('IndexedDB bloqueado'));
    }
  });
}

async function idbPut(asset: MediaAsset): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(asset);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // fallback silently to memory cache
  }
}

async function idbGet(id: string): Promise<MediaAsset | null> {
  try {
    const db = await openMediaDb();
    return await new Promise<MediaAsset | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as MediaAsset) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbDelete(id: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function compressImageFile(
  file: File,
  kind: MediaAsset['kind'],
): Promise<{ dataUrl: string; mimeType: string }> {
  const maxDim = kind === 'transfer' || kind === 'invoice' ? 1000 : 480;
  const quality = kind === 'transfer' || kind === 'invoice' ? 0.78 : kind === 'logo' ? 0.85 : 0.72;
  const keepAlpha = kind === 'logo' && (file.type === 'image/png' || file.type === 'image/webp');

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(file);
  });

  if (!rawDataUrl.startsWith('data:image/')) {
    return { dataUrl: rawDataUrl, mimeType: file.type || 'image/jpeg' };
  }

  return await new Promise<{ dataUrl: string; mimeType: string }>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataUrl: rawDataUrl, mimeType: file.type || 'image/jpeg' });
          return;
        }
        if (!keepAlpha) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const outMime = keepAlpha ? 'image/png' : 'image/jpeg';
        const outUrl = keepAlpha ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', quality);
        resolve({ dataUrl: outUrl, mimeType: outMime });
      } catch {
        resolve({ dataUrl: rawDataUrl, mimeType: file.type || 'image/jpeg' });
      }
    };
    img.onerror = () => resolve({ dataUrl: rawDataUrl, mimeType: file.type || 'image/jpeg' });
    img.src = rawDataUrl;
  });
}

export async function saveMediaAsset(params: {
  file: File;
  kind: MediaAsset['kind'];
  existingId?: string;
}): Promise<MediaAsset> {
  const id =
    params.existingId ||
    `med_${params.kind}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const { dataUrl, mimeType } = await compressImageFile(params.file, params.kind);
  const asset: MediaAsset = {
    id,
    kind: params.kind,
    mimeType,
    dataUrl,
    createdAt: new Date().toISOString(),
  };
  memoryCache.set(id, dataUrl);
  await idbPut(asset);
  notifyListeners();

  // Best-effort cloud sync without blocking UI
  void saveMediaToFirestore(asset);
  return asset;
}

export async function resolveMediaUrl(mediaId?: string): Promise<string | null> {
  if (!mediaId) return null;
  const cached = memoryCache.get(mediaId);
  if (cached) return cached;

  const local = await idbGet(mediaId);
  if (local?.dataUrl) {
    memoryCache.set(mediaId, local.dataUrl);
    return local.dataUrl;
  }

  const remote = await loadMediaFromFirestore(mediaId);
  if (remote?.dataUrl) {
    memoryCache.set(mediaId, remote.dataUrl);
    await idbPut(remote);
    notifyListeners();
    return remote.dataUrl;
  }

  return null;
}

export async function deleteMediaAsset(mediaId?: string): Promise<void> {
  if (!mediaId) return;
  memoryCache.delete(mediaId);
  await idbDelete(mediaId);
  notifyListeners();
  void deleteMediaFromFirestore(mediaId);
}

export function useMediaUrl(mediaId?: string, fallbackUrl?: string): string | null {
  const [resolved, setResolved] = useState<string | null>(() => {
    if (mediaId && memoryCache.has(mediaId)) return memoryCache.get(mediaId) || null;
    return fallbackUrl || null;
  });

  useEffect(() => {
    let active = true;
    const sync = async () => {
      if (!mediaId) {
        if (active) setResolved(fallbackUrl || null);
        return;
      }
      const url = await resolveMediaUrl(mediaId);
      if (active) {
        setResolved(url || fallbackUrl || null);
      }
    };
    void sync();

    const listener = () => {
      if (mediaId && memoryCache.has(mediaId)) {
        setResolved(memoryCache.get(mediaId) || fallbackUrl || null);
      } else if (!mediaId) {
        setResolved(fallbackUrl || null);
      }
    };
    listeners.add(listener);
    return () => {
      active = false;
      listeners.delete(listener);
    };
  }, [mediaId, fallbackUrl]);

  return resolved;
}
