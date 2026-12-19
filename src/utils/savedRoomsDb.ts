import type { BoardPage } from '../types/whiteboard';

export interface SavedRoomRecord {
  roomCode: string;
  roomName: string;
  boards: BoardPage[];
  activeBoardId?: string;
  lastSavedAt: number;
  role: 'host' | 'guest';
}

const DB_NAME = 'studyboard_saved_rooms_db';
const DB_VERSION = 1;
const STORE_NAME = 'saved_rooms';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window) || !window.indexedDB) {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }

    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, {
            keyPath: 'roomCode',
          });
          store.createIndex('lastSavedAt', 'lastSavedAt', { unique: false });
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = () => {
        reject(
          request.error || new Error('Could not open local Saved Rooms storage.')
        );
      };

      request.onblocked = () => {
        reject(new Error('Saved Rooms storage is currently blocked.'));
      };
    } catch (err) {
      reject(
        err instanceof Error
          ? err
          : new Error('Unable to access local IndexedDB storage.')
      );
    }
  });
}

function runTransaction<T>(
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore, resolve: (val: T) => void, reject: (err: Error) => void) => void
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        let settled = false;
        const finishResolve = (val: T) => {
          if (settled) return;
          settled = true;
          resolve(val);
        };
        const finishReject = (err: Error) => {
          if (settled) return;
          settled = true;
          reject(err);
        };

        try {
          const tx = db.transaction(STORE_NAME, mode);
          const store = tx.objectStore(STORE_NAME);

          tx.oncomplete = () => {
            db.close();
          };
          tx.onerror = () => {
            db.close();
            finishReject(
              tx.error || new Error('Local room storage operation failed.')
            );
          };
          tx.onabort = () => {
            db.close();
            finishReject(
              tx.error || new Error('Local room storage operation was aborted.')
            );
          };

          executor(store, finishResolve, finishReject);
        } catch (err) {
          db.close();
          finishReject(
            err instanceof Error
              ? err
              : new Error('Failed to run local storage transaction.')
          );
        }
      })
  );
}

export async function saveRoom(record: SavedRoomRecord): Promise<void> {
  const cleanCode = record.roomCode.trim().toUpperCase();
  if (!cleanCode) {
    throw new Error('Room code is required to save a room.');
  }

  const payload: SavedRoomRecord = {
    roomCode: cleanCode,
    roomName: record.roomName.trim() || `Study Room (${cleanCode})`,
    boards: record.boards,
    activeBoardId: record.activeBoardId,
    lastSavedAt: record.lastSavedAt || Date.now(),
    role: record.role,
  };

  await runTransaction<void>('readwrite', (store, resolve, reject) => {
    const req = store.put(payload);
    req.onsuccess = () => resolve();
    req.onerror = () =>
      reject(req.error || new Error('Failed to save room to IndexedDB.'));
  });
}

export async function getSavedRoom(
  roomCode: string
): Promise<SavedRoomRecord | null> {
  const cleanCode = roomCode.trim().toUpperCase();
  if (!cleanCode) return null;

  return runTransaction<SavedRoomRecord | null>(
    'readonly',
    (store, resolve, reject) => {
      const req = store.get(cleanCode);
      req.onsuccess = () => {
        resolve((req.result as SavedRoomRecord | undefined) || null);
      };
      req.onerror = () =>
        reject(req.error || new Error('Failed to read saved room.'));
    }
  );
}

export async function getAllSavedRooms(): Promise<SavedRoomRecord[]> {
  return runTransaction<SavedRoomRecord[]>(
    'readonly',
    (store, resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => {
        const list = ((req.result as SavedRoomRecord[] | undefined) || []).slice();
        list.sort((a, b) => (b.lastSavedAt || 0) - (a.lastSavedAt || 0));
        resolve(list);
      };
      req.onerror = () =>
        reject(req.error || new Error('Failed to load saved rooms.'));
    }
  );
}

export async function renameSavedRoom(
  roomCode: string,
  newName: string
): Promise<SavedRoomRecord | null> {
  const cleanCode = roomCode.trim().toUpperCase();
  const cleanName = newName.trim().slice(0, 60);
  if (!cleanCode || !cleanName) return null;

  return runTransaction<SavedRoomRecord | null>(
    'readwrite',
    (store, resolve, reject) => {
      const getReq = store.get(cleanCode);
      getReq.onsuccess = () => {
        const existing = getReq.result as SavedRoomRecord | undefined;
        if (!existing) {
          resolve(null);
          return;
        }
        const updated: SavedRoomRecord = {
          ...existing,
          roomName: cleanName,
        };
        const putReq = store.put(updated);
        putReq.onsuccess = () => resolve(updated);
        putReq.onerror = () =>
          reject(putReq.error || new Error('Failed to rename saved room.'));
      };
      getReq.onerror = () =>
        reject(getReq.error || new Error('Failed to read room for rename.'));
    }
  );
}

export async function deleteSavedRoom(roomCode: string): Promise<void> {
  const cleanCode = roomCode.trim().toUpperCase();
  if (!cleanCode) return;

  await runTransaction<void>('readwrite', (store, resolve, reject) => {
    const req = store.delete(cleanCode);
    req.onsuccess = () => resolve();
    req.onerror = () =>
      reject(req.error || new Error('Failed to delete saved room.'));
  });
}
