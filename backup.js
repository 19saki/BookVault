/* Manual folder backup via File System Access API (Chrome / Edge)
   - User picks a folder once (remembered in IndexedDB)
   - Clicking「备份」writes bookvault-latest.json there (user gesture → permission OK)
   - Falls back to browser download if no folder / unsupported browser
*/
(function (global) {
  'use strict';

  const IDB_NAME = 'bookvault-backup-fs';
  const IDB_STORE = 'handles';
  const IDB_KEY = 'backupDir';
  const LATEST_NAME = 'bookvault-latest.json';

  let getter = null;
  let dirHandle = null;
  let statusListeners = [];

  function register(fn) {
    getter = typeof fn === 'function' ? fn : null;
  }

  function onStatus(fn) {
    if (typeof fn === 'function') statusListeners.push(fn);
  }

  function supportsFs() {
    return typeof window.showDirectoryPicker === 'function' && typeof indexedDB !== 'undefined';
  }

  function snapshot() {
    if (!getter) return null;
    try { return getter(); } catch (err) {
      console.warn('[BookVaultBackup] getter failed', err);
      return null;
    }
  }

  function emitStatus(extra = {}) {
    const info = {
      supported: supportsFs(),
      linked: !!dirHandle,
      name: dirHandle?.name || '',
      ...extra,
    };
    statusListeners.forEach(fn => {
      try { fn(info); } catch { /* ignore */ }
    });
    return info;
  }

  function openIdb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGet() {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const req = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbSet(handle) {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function idbClear() {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function hasPermission(handle, mode = 'readwrite') {
    if (!handle) return false;
    try {
      return (await handle.queryPermission({ mode })) === 'granted';
    } catch {
      return false;
    }
  }

  async function askPermission(handle, mode = 'readwrite') {
    if (!handle) return false;
    if (await hasPermission(handle, mode)) return true;
    try {
      return (await handle.requestPermission({ mode })) === 'granted';
    } catch {
      return false;
    }
  }

  async function pickFolder() {
    if (!supportsFs()) {
      throw new Error('当前浏览器不支持选择文件夹（请用 Chrome / Edge）');
    }
    const handle = await window.showDirectoryPicker({
      id: 'bookvault-backup',
      mode: 'readwrite',
      startIn: 'documents',
    });
    await idbSet(handle);
    dirHandle = handle;
    emitStatus({ ready: true });
    return handle;
  }

  async function restoreHandle() {
    if (!supportsFs()) return false;
    try {
      const handle = await idbGet();
      if (!handle) {
        emitStatus({ ready: false });
        return false;
      }
      dirHandle = handle;
      const granted = await hasPermission(handle, 'readwrite');
      emitStatus({ ready: granted, needsGesture: !granted });
      return granted;
    } catch {
      emitStatus({ ready: false });
      return false;
    }
  }

  async function clearFolder() {
    dirHandle = null;
    await idbClear();
    emitStatus({ ready: false, linked: false, name: '' });
  }

  async function writeToDir(data) {
    if (!dirHandle) throw new Error('未配置备份文件夹');
    // Called from button click → requestPermission is OK here
    if (!(await askPermission(dirHandle, 'readwrite'))) {
      throw new Error('未获得文件夹写入权限');
    }
    const text = JSON.stringify(data, null, 2);

    const latest = await dirHandle.getFileHandle(LATEST_NAME, { create: true });
    const w1 = await latest.createWritable();
    await w1.write(text);
    await w1.close();

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    try {
      const dated = await dirHandle.getFileHandle(`bookvault-${stamp}.json`, { create: true });
      const w2 = await dated.createWritable();
      await w2.write(text);
      await w2.close();
    } catch { /* ignore */ }

    emitStatus({ ready: true });
    return { ok: true, via: 'folder', name: dirHandle.name };
  }

  function downloadJson(data) {
    const stamp = new Date().toISOString().slice(0, 10);
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })),
      download: `bookvault-${stamp}.json`,
    });
    a.click();
    URL.revokeObjectURL(a.href);
    return { ok: true, via: 'download' };
  }

  /** Primary action: user clicked「备份」 */
  async function backupNow({ alsoDownload = false } = {}) {
    const data = snapshot();
    if (!data) return { ok: false, via: 'none', error: '无数据' };

    if (dirHandle || supportsFs()) {
      if (!dirHandle) await restoreHandle();
      if (dirHandle) {
        try {
          const result = await writeToDir(data);
          if (alsoDownload) downloadJson(data);
          return result;
        } catch (err) {
          // Fall through to download
          console.warn('[BookVaultBackup]', err);
          if (!alsoDownload) {
            downloadJson(data);
            return { ok: true, via: 'download', warning: err.message || '已改为浏览器下载' };
          }
        }
      }
    }

    downloadJson(data);
    return { ok: true, via: 'download' };
  }

  async function fetchLatest() {
    if (!dirHandle) return null;
    try {
      if (!(await hasPermission(dirHandle, 'read'))) return null;
      const fileHandle = await dirHandle.getFileHandle(LATEST_NAME);
      const file = await fileHandle.getFile();
      return JSON.parse(await file.text());
    } catch {
      return null;
    }
  }

  async function getStatusAsync() {
    if (!dirHandle) {
      try { dirHandle = await idbGet(); } catch { /* ignore */ }
    }
    const granted = dirHandle ? await hasPermission(dirHandle, 'readwrite') : false;
    return emitStatus({
      linked: !!dirHandle,
      ready: granted,
      needsGesture: !!dirHandle && !granted,
      name: dirHandle?.name || '',
    });
  }

  // --- Compatibility shims (old call sites) ---
  function schedule() { /* manual-only mode: no background writes */ }
  function flushSync() { return false; }
  async function flush() {
    return { bookvault: await backupNow() };
  }
  async function writeBundle(data, { downloadFallback = false } = {}) {
    if (dirHandle) {
      try {
        return await writeToDir(data);
      } catch (err) {
        if (downloadFallback) return downloadJson(data);
        return { ok: false, via: 'none', error: String(err.message || err) };
      }
    }
    if (downloadFallback) return downloadJson(data);
    return { ok: false, via: 'none' };
  }
  function armAutoFlush() { /* no-op in manual mode */ }

  global.BookVaultBackup = {
    register,
    backupNow,
    pickFolder,
    restoreHandle,
    clearFolder,
    fetchLatest,
    downloadJson,
    writeBundle,
    flush,
    flushSync,
    schedule,
    armAutoFlush,
    onStatus,
    getStatus: () => emitStatus(),
    getStatusAsync,
    supportsFs,
    writeOne(_k, data, opts) { return writeBundle(data, opts); },
  };
})(window);
