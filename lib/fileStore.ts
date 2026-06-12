// IndexedDB-backed PDF store. localStorage can only hold the file *name*, which
// is why the spec "disappeared" between sessions. IndexedDB stores the actual
// bytes (Blobs survive the structured-clone boundary), so a spec uploaded once
// is genuinely remembered — review thousands of machines against it, no re-upload.
//
// Still 100% client-side: no server, no backend. This is the right persistence
// layer for a single-user demo that must feel production-grade.

const DB_NAME = 'pgesco_files';
const STORE = 'files';
const VERSION = 1;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this environment.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB.'));
  });
}

/** Store a PDF under `id`. Overwrites any existing entry with the same id. */
export async function putFile(id: string, file: Blob): Promise<void> {
  const db = await openDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(file, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to store file.'));
      tx.onabort = () => reject(tx.error ?? new Error('Store transaction aborted.'));
    });
  } finally {
    db.close();
  }
}

/**
 * Retrieve a stored PDF as a File ready for FormData upload. Returns null if the
 * id is not present (e.g. data created before IndexedDB persistence existed).
 */
export async function getFile(id: string, name = 'document.pdf'): Promise<File | null> {
  const db = await openDB();
  try {
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error ?? new Error('Failed to read file.'));
    });
    if (!blob) return null;
    return new File([blob], name, { type: 'application/pdf' });
  } finally {
    db.close();
  }
}

/** True if a PDF is present for `id`. */
export async function hasFile(id: string): Promise<boolean> {
  const db = await openDB();
  try {
    const count = await new Promise<number>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).count(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Failed to count file.'));
    });
    return count > 0;
  } finally {
    db.close();
  }
}

/** Remove a stored PDF. No-op if absent. */
export async function deleteFile(id: string): Promise<void> {
  const db = await openDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete file.'));
    });
  } finally {
    db.close();
  }
}
