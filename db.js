/*
 * Lưu trữ cục bộ: IndexedDB (kho key-value), dự phòng localStorage,
 * kèm đồng bộ 2 chiều thời gian thực qua Firebase Auth + Cloud Firestore.
 */
(function (global) {
  'use strict';

  const DB_NAME = 'AppMyLifeDB';
  const STORE = 'kv';
  const LS_PREFIX = 'appmylife:';
  let dbPromise = null;
  let useLS = false;

  // Cấu hình Firebase dự án AppMyLife
  const firebaseConfig = {
    apiKey: "AIzaSyDdCDijLx37BKFUVmYEZh8N2Ky2_yWn3bU",
    authDomain: "appmylife.firebaseapp.com",
    projectId: "appmylife",
    storageBucket: "appmylife.firebasestorage.app",
    messagingSenderId: "6560494571",
    appId: "1:6560494571:web:00ebc8cd2ed3664bee1fae"
  };

  // --- LỚP LƯU TRỮ CỤC BỘ (INDEXEDDB / LOCALSTORAGE) ---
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

  async function localGet(key) {
    if (!useLS) {
      try { return await tx('readonly', (s) => s.get(key)); }
      catch (e) { console.warn('[DB] Chuyển sang localStorage:', e); useLS = true; }
    }
    const raw = localStorage.getItem(LS_PREFIX + key);
    return raw ? JSON.parse(raw) : undefined;
  }

  async function localSet(key, value) {
    if (!useLS) {
      try { await tx('readwrite', (s) => s.put(value, key)); return; }
      catch (e) { console.warn('[DB] Chuyển sang localStorage:', e); useLS = true; }
    }
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
  }

  async function localDel(key) {
    if (!useLS) {
      try { await tx('readwrite', (s) => s.delete(key)); return; }
      catch (e) { console.warn('[DB] Chuyển sang localStorage:', e); useLS = true; }
    }
    localStorage.removeItem(LS_PREFIX + key);
  }

  async function localGetAllEntries() {
    const out = [];
    if (!useLS) {
      try {
        const db = await open();
        await new Promise((resolve, reject) => {
          const t = db.transaction(STORE, 'readonly');
          const store = t.objectStore(STORE);
          const req = store.openCursor();
          req.onsuccess = (ev) => {
            const cursor = ev.target.result;
            if (cursor) {
              out.push([cursor.key, cursor.value]);
              cursor.continue();
            }
          };
          t.oncomplete = () => resolve();
          t.onerror = () => reject(t.error);
        });
        return out;
      } catch (e) { useLS = true; }
    }
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LS_PREFIX)) {
        const realKey = k.slice(LS_PREFIX.length);
        try { out.push([realKey, JSON.parse(localStorage.getItem(k))]); } catch (_) {}
      }
    }
    return out;
  }

  // --- LỚP ĐỒNG BỘ FIREBASE FIRESTORE ---
  let auth = null;
  let fs = null;
  let currentUser = null;
  let unsubSnapshot = null;
  let reloadTimer = null;
  const DEVICE_ID = localStorage.getItem('appmylife:device_id') || (() => {
    const id = 'dev_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem('appmylife:device_id', id);
    return id;
  })();

  function setBadge(color, text, detail) {
    const dot = document.getElementById('sync-dot');
    const lbl = document.getElementById('sync-label');
    const det = document.getElementById('sync-status-detail');
    if (dot) dot.style.background = color;
    if (lbl) lbl.textContent = text;
    if (det && detail) det.textContent = detail;
  }

  function encodeDocId(key) {
    return encodeURIComponent(String(key));
  }

  async function pushKeyToCloud(key, value) {
    if (!fs || !currentUser) return;
    try {
      setBadge('#f59e0b', 'Đang lưu...', 'Đang đồng bộ lên Cloud...');
      const docRef = fs.collection('users').doc(currentUser.uid).collection('kv').doc(encodeDocId(key));
      await docRef.set({
        key: String(key),
        payload: JSON.stringify(value),
        updatedAt: Date.now(),
        deviceId: DEVICE_ID
      });
      setBadge('#10b981', 'Đã đồng bộ', 'Đã đồng bộ lúc ' + new Date().toLocaleTimeString('vi-VN'));
    } catch (e) {
      console.error('[Sync Push Error]', e);
      setBadge('#ef4444', 'Lỗi sync', e.message || 'Lỗi mạng');
    }
  }

  async function deleteKeyFromCloud(key) {
    if (!fs || !currentUser) return;
    try {
      const docRef = fs.collection('users').doc(currentUser.uid).collection('kv').doc(encodeDocId(key));
      await docRef.delete();
      setBadge('#10b981', 'Đã đồng bộ', 'Đã xóa trên Cloud');
    } catch (e) {
      console.error('[Sync Delete Error]', e);
    }
  }

  async function pushAllLocalToCloud() {
    if (!fs || !currentUser) return;
    setBadge('#f59e0b', 'Đang đẩy...', 'Đang tải dữ liệu máy này lên Cloud...');
    const entries = await localGetAllEntries();
    for (const [k, v] of entries) {
      if (v !== undefined) await pushKeyToCloud(k, v);
    }
    setBadge('#10b981', 'Đã đồng bộ', `Đã đồng bộ ${entries.length} mục lên Cloud`);
  }

  function scheduleAppRefresh() {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => {
      // Phát sự kiện để UI cập nhật hoặc tải lại nhẹ nếu cần
      window.dispatchEvent(new CustomEvent('appmylife:synced'));
      if (typeof global.renderAll === 'function') {
        try { global.renderAll(); return; } catch (_) {}
      }
      // Nếu app chưa có hàm renderAll toàn cục, reload mượt khi không đang gõ phím
      const active = document.activeElement;
      const isTyping = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
      if (!isTyping) location.reload();
    }, 600);
  }

  function startRealtimeListener(uid) {
    if (unsubSnapshot) { unsubSnapshot(); unsubSnapshot = null; }
    const colRef = fs.collection('users').doc(uid).collection('kv');
    let isFirstLoad = true;

    unsubSnapshot = colRef.onSnapshot(async (snap) => {
      try {
        // Lần đầu tiên kết nối: nếu Cloud trống mà máy này có dữ liệu -> đẩy toàn bộ lên Cloud
        if (isFirstLoad && snap.empty) {
          isFirstLoad = false;
          const localEntries = await localGetAllEntries();
          if (localEntries.length > 0) {
            await pushAllLocalToCloud();
            return;
          }
        }
        isFirstLoad = false;

        let changedFromOtherDevice = false;
        for (const change of snap.docChanges()) {
          const data = change.doc.data();
          if (!data || !data.key) continue;
          // Bỏ qua thay đổi do chính thiết bị này vừa đẩy lên
          if (data.deviceId === DEVICE_ID) continue;

          if (change.type === 'added' || change.type === 'modified') {
            const parsed = JSON.parse(data.payload);
            const cur = await localGet(data.key);
            if (JSON.stringify(cur) !== data.payload) {
              await localSet(data.key, parsed);
              changedFromOtherDevice = true;
            }
          } else if (change.type === 'removed') {
            await localDel(data.key);
            changedFromOtherDevice = true;
          }
        }

        setBadge('#10b981', 'Đã đồng bộ', 'Kết nối thời gian thực ổn định');
        if (changedFromOtherDevice) scheduleAppRefresh();
      } catch (e) {
        console.error('[Snapshot Error]', e);
      }
    }, (err) => {
      console.error('[Firestore Listen Error]', err);
      setBadge('#ef4444', 'Lỗi quyền', 'Kiểm tra lại Firestore Rules');
    });
  }

  // --- API CÔNG KHAI GIỮ NGUYÊN 100% CHO APP.JS ---
  async function get(key) {
    return localGet(key);
  }

  async function set(key, value) {
    await localSet(key, value);
    pushKeyToCloud(key, value); // Chạy nền không chặn UI offline
  }

  async function del(key) {
    await localDel(key);
    deleteKeyFromCloud(key);
  }

  async function estimate() {
    try {
      if (navigator.storage && navigator.storage.estimate) return await navigator.storage.estimate();
    } catch (e) {}
    return null;
  }

  async function persist() {
    try {
      if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
    } catch (e) {}
    return false;
  }

  // --- KHỞI TẠO FIREBASE & GẮN SỰ KIỆN GIAO DIỆN ---
  function initCloudUI() {
    if (!global.firebase) {
      setBadge('#94a3b8', 'Offline', 'Không tải được Firebase SDK');
      return;
    }
    if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
    auth = firebase.auth();
    fs = firebase.firestore();

    const badge = document.getElementById('sync-badge');
    const modal = document.getElementById('modal-sync');
    const closeBg = document.getElementById('sync-close-bg');
    const closeBtn = document.getElementById('sync-close-btn');
    const loggedOutBox = document.getElementById('sync-logged-out');
    const loggedInBox = document.getElementById('sync-logged-in');
    const loginForm = document.getElementById('sync-login-form');
    const errBox = document.getElementById('sync-err');
    const userEmailEl = document.getElementById('sync-user-email');
    const forceBtn = document.getElementById('sync-force-btn');
    const logoutBtn = document.getElementById('sync-logout-btn');

    const openModal = () => modal && modal.classList.remove('hidden');
    const closeModal = () => modal && modal.classList.add('hidden');

    if (badge) badge.addEventListener('click', openModal);
    if (closeBg) closeBg.addEventListener('click', closeModal);
    if (closeBtn) closeBtn.addEventListener('click', closeModal);

    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        errBox.textContent = '';
        const email = document.getElementById('sync-email').value.trim();
        const pass = document.getElementById('sync-pass').value;
        const btn = document.getElementById('sync-submit');
        btn.disabled = true;
        btn.textContent = 'Đang đăng nhập...';
        try {
          await auth.signInWithEmailAndPassword(email, pass);
          closeModal();
        } catch (err) {
          errBox.textContent = 'Sai email/mật khẩu hoặc lỗi mạng: ' + err.message;
        } finally {
          btn.disabled = false;
          btn.textContent = 'Đăng nhập & Đồng bộ ngay';
        }
      });
    }

    if (forceBtn) {
      forceBtn.addEventListener('click', async () => {
        forceBtn.disabled = true;
        await pushAllLocalToCloud();
        forceBtn.disabled = false;
      });
    }

    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        if (unsubSnapshot) { unsubSnapshot(); unsubSnapshot = null; }
        await auth.signOut();
      });
    }

    auth.onAuthStateChanged((user) => {
      currentUser = user;
      if (user) {
        if (loggedOutBox) loggedOutBox.classList.add('hidden');
        if (loggedInBox) loggedInBox.classList.remove('hidden');
        if (userEmailEl) userEmailEl.textContent = user.email;
        setBadge('#f59e0b', 'Đang kết nối...', 'Đang đồng bộ dữ liệu...');
        startRealtimeListener(user.uid);
      } else {
        if (loggedOutBox) loggedOutBox.classList.remove('hidden');
        if (loggedInBox) loggedInBox.classList.add('hidden');
        setBadge('#94a3b8', 'Chưa sync', 'Chưa đăng nhập Cloud');
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCloudUI);
  } else {
    initCloudUI();
  }

  global.DB = {
    get,
    set,
    del,
    estimate,
    persist,
    syncNow: pushAllLocalToCloud,
    get backend() { return useLS ? 'localStorage' : 'IndexedDB'; }
  };
})(window);