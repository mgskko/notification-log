// 기기 안 IndexedDB에만 저장한다. 네트워크 전송 없음.
const DB_NAME = 'notification-log';
const STORE = 'records';
const META = 'meta';

let dbPromise;

function open() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      const s = db.createObjectStore(STORE, { keyPath: 'key' });
      s.createIndex('ts', 'ts');
      db.createObjectStore(META);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export async function getAll() {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// 새로 추가된 건수를 돌려준다 (이미 있는 건은 그대로 둠).
export async function addMany(records) {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  const store = tx.objectStore(STORE);
  let added = 0;
  for (const r of records) {
    const req = store.add(r);
    req.onsuccess = () => added++;
    req.onerror = (e) => {
      e.preventDefault(); // 같은 key(이미 저장된 기록)는 무시
      e.stopPropagation();
    };
  }
  await done(tx);
  return added;
}

export async function deleteBefore(ts) {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).index('ts').openCursor(IDBKeyRange.upperBound(ts, true)).onsuccess = (e) => {
    const c = e.target.result;
    if (c) {
      c.delete();
      c.continue();
    }
  };
  await done(tx);
}

export async function clearAll() {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).clear();
  await done(tx);
}

export async function getMeta(key, fallback) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction(META).objectStore(META).get(key);
    req.onsuccess = () => resolve(req.result ?? fallback);
    req.onerror = () => reject(req.error);
  });
}

export async function setMeta(key, value) {
  const db = await open();
  const tx = db.transaction(META, 'readwrite');
  tx.objectStore(META).put(value, key);
  await done(tx);
}
