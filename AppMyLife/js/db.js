/*
 * Lưu trữ cục bộ: IndexedDB (kho key-value), tự động dự phòng sang localStorage nếu IndexedDB không khả dụng.
 */
(function (global) {
  'use strict';
  const DB_NAME = 'AppMyLifeDB';
  const STORE = 'kv';
  const LS_PREFIX = 'appmylife:';
  let dbPromise = null;
  let useLS = false;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in global)) return reject(new Error('IndexedDB không khả dụng'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('IndexedDB bị chặn'));
    });
    return dbPromise;
  }

  function tx(mode, fn) {
    return open().then((db) => new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const store = t.objectStore(STORE);
      const req = fn(store);
      t.oncomplete = () => resolve(req && req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    }));
  }

  async function get(key) {
    if (!useLS) {
      try { return await tx('readonly', (s) => s.get(key)); }
      catch (e) { console.warn('[DB] Chuyển sang localStorage:', e); useLS = true; }
    }
    const raw = localStorage.getItem(LS_PREFIX + key);
    return raw ? JSON.parse(raw) : undefined;
  }

  async function set(key, value) {
    if (!useLS) {
      try { await tx('readwrite', (s) => s.put(value, key)); return; }
      catch (e) { console.warn('[DB] Chuyển sang localStorage:', e); useLS = true; }
    }
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
  }

  async function del(key) {
    if (!useLS) {
      try { await tx('readwrite', (s) => s.delete(key)); return; }
      catch (e) { console.warn('[DB] Chuyển sang localStorage:', e); useLS = true; }
    }
    localStorage.removeItem(LS_PREFIX + key);
  }

  async function estimate() {
    try {
      if (navigator.storage && navigator.storage.estimate) return await navigator.storage.estimate();
    } catch (e) { /* ignore */ }
    return null;
  }

  async function persist() {
    try {
      if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
    } catch (e) { /* ignore */ }
    return false;
  }

  global.DB = { get, set, del, estimate, persist, get backend() { return useLS ? 'localStorage' : 'IndexedDB'; } };
})(window);
