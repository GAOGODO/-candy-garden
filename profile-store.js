/* One read/write transaction per change: tabs always mutate the latest profile. */
window.CandyProfiles = async function (C, key) {
  let db, memory, revision = 0;
  // A separate namespace prevents an already-open test build from overwriting
  // formal progress. Never import the v1 test profile into this namespace.
  const release = key === window.CandyProfiles.KEY ? 'formal-2026-10' : null;
  const legacyKeys = release ? ['candy-garden.profile.v1'] : [];
  const listeners = new Set();
  const epoch = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const initial = () => {
    try { return C.normalizeProfile(JSON.parse(localStorage.getItem(key))); }
    catch { return C.newProfile(); }
  };
  try {
    db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('candy-garden', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('profiles');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('存档数据库被占用'));
    });
  } catch { memory = { profile: initial(), revision: 0, epoch: epoch(), release }; }
  function transaction(change, initialize = false) {
    if (!db) {
      const next = structuredClone(memory);
      const result = change ? change(next.profile) : undefined;
      if (change) { next.revision++; memory = next; }
      return Promise.resolve({ ...structuredClone(memory), result });
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction('profiles', change || initialize ? 'readwrite' : 'readonly');
      const store = tx.objectStore('profiles'), request = store.get(key);
      let next, result, failure;
      request.onsuccess = () => {
        next = request.result || { profile: initial(), revision: 0, epoch: epoch() };
        try {
          if (initialize && release && next.release !== release) {
            // The new profile and one-time cleanup marker commit together.
            for (const legacyKey of legacyKeys) store.delete(legacyKey);
            next.release = release;
          }
          if (change) {
            result = change(next.profile);
            next.revision++;
          }
          if (change || initialize) store.put(next, key);
        } catch (error) { failure = error; tx.abort(); }
      };
      tx.oncomplete = () => resolve({ ...next, result });
      tx.onabort = () => reject(failure || tx.error || new Error('存档更新失败'));
      tx.onerror = () => {}; // onabort reports the failed transaction once.
    });
  }
  // A browser may allow opening the database but deny the first write.
  let initialized;
  try { initialized = await transaction(null, true); }
  catch { db?.close(); db = null; memory = { profile: initial(), revision: 0, epoch: epoch(), release }; initialized = structuredClone(memory); }
  function exportRecord(record) {
    try {
      // Save the formal profile before removing only this game's test backup.
      localStorage.setItem(key, JSON.stringify(record.profile));
      for (const legacyKey of legacyKeys) localStorage.removeItem(legacyKey);
    } catch {}
  }
  exportRecord(initialized);
  async function read() { return transaction(); }
  async function update(change) {
    const record = await transaction(change);
    // Compatibility export and cross-tab signal. IndexedDB remains authoritative.
    exportRecord(record);
    return record;
  }
  async function notify() {
    try {
      const record = await read();
      if (record.revision > revision) {
        revision = record.revision;
        listeners.forEach(listener => listener(record));
      }
    } catch {} // A transient read failure must not erase the in-memory view.
  }
  let channel;
  try { channel = new BroadcastChannel('candy-garden.profile'); } catch {}
  if (channel) channel.onmessage = notify;
  addEventListener('storage', event => { if (event.key === key) notify(); });
  addEventListener('focus', notify);
  return {
    read, persistent: !!db,
    async update(change) {
      const record = await update(change);
      channel?.postMessage(record.revision);
      return record;
    },
    subscribe(listener) { listeners.add(listener); },
    reset(profile) { Object.keys(profile).forEach(k => delete profile[k]); Object.assign(profile, C.newProfile(), { resetId: epoch() }); }
  };
};
window.CandyProfiles.KEY = 'candy-garden.profile.v2';
