// Provider lưu trữ cục bộ bằng IndexedDB (giữ tương thích 100% với dữ liệu hiện tại & hoạt động offline).

const DB_NAME = 'so_ky_niem_db'
const DB_VERSION = 2
const STORES = {
  albums: 'albums',
  guestbook: 'guestbook',
  meta: 'meta',
  media: 'media',
  mediaKeys: 'mediaKeys',
}

let dbPromise = null
const memoryFallback = {
  albums: new Map(),
  guestbook: new Map(),
  meta: new Map(),
  media: new Map(),
  mediaKeys: new Map(),
}

function openDB() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null)
      return
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORES.albums)) {
          db.createObjectStore(STORES.albums, { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains(STORES.guestbook)) {
          db.createObjectStore(STORES.guestbook, { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains(STORES.meta)) {
          db.createObjectStore(STORES.meta, { keyPath: 'key' })
        }
        if (!db.objectStoreNames.contains(STORES.media)) {
          db.createObjectStore(STORES.media, { keyPath: 'path' })
        }
        if (!db.objectStoreNames.contains(STORES.mediaKeys)) {
          db.createObjectStore(STORES.mediaKeys, { keyPath: 'id' })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

export async function idbGetAll(storeName) {
  const db = await openDB()
  if (!db) {
    const map = memoryFallback[storeName]
    return map ? [...map.values()] : []
  }
  return new Promise((resolve) => {
    const tx = db.transaction(storeName, 'readonly')
    const req = tx.objectStore(storeName).getAll()
    req.onsuccess = () => resolve(req.result || [])
    req.onerror = () => resolve([])
  })
}

export async function idbGet(storeName, key) {
  const db = await openDB()
  if (!db) {
    const map = memoryFallback[storeName]
    return map ? map.get(key) || null : null
  }
  return new Promise((resolve) => {
    const tx = db.transaction(storeName, 'readonly')
    const req = tx.objectStore(storeName).get(key)
    req.onsuccess = () => resolve(req.result || null)
    req.onerror = () => resolve(null)
  })
}

export async function idbPut(storeName, value) {
  const db = await openDB()
  if (!db) {
    const map = memoryFallback[storeName]
    if (map) {
      const key =
        storeName === STORES.meta
          ? value.key
          : storeName === STORES.media
            ? value.path
            : value.id
      map.set(key, value)
    }
    return true
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite')
    tx.objectStore(storeName).put(value)
    tx.oncomplete = () => resolve(true)
    tx.onerror = () => reject(tx.error || new Error('Không thể lưu dữ liệu.'))
  })
}

export async function idbDelete(storeName, key) {
  const db = await openDB()
  if (!db) {
    const map = memoryFallback[storeName]
    if (map) map.delete(key)
    return true
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite')
    tx.objectStore(storeName).delete(key)
    tx.oncomplete = () => resolve(true)
    tx.onerror = () => reject(tx.error || new Error('Không thể xóa dữ liệu.'))
  })
}

export async function getMeta(key, fallback) {
  const rec = await idbGet(STORES.meta, key)
  return rec && rec.value !== undefined ? rec.value : fallback
}

export async function setMeta(key, value) {
  await idbPut(STORES.meta, { key, value })
  return value
}

export function createLocalProvider() {
  return {
    name: 'local',
    async saveMediaBinary(path, blob, mimeType) {
      await idbPut(STORES.media, {
        path,
        blob,
        mimeType: mimeType || blob?.type || 'application/octet-stream',
        createdAt: Date.now(),
      })
      return { path }
    },
    async loadMediaBinary(path) {
      const rec = await idbGet(STORES.media, path)
      return rec?.blob || null
    },
    async saveMediaKey(keyRecord) {
      await idbPut(STORES.mediaKeys, keyRecord)
      return keyRecord
    },
    async loadMediaKey(keyId) {
      return idbGet(STORES.mediaKeys, keyId)
    },
    async saveRecord(id, data) {
      const collection = data?.collection || STORES.meta
      if (collection === STORES.albums) return idbPut(STORES.albums, { ...data, id })
      if (collection === STORES.guestbook) return idbPut(STORES.guestbook, { ...data, id })
      return setMeta(id, data)
    },
    async loadRecord(id, collection = STORES.meta) {
      if (collection === STORES.albums) return idbGet(STORES.albums, id)
      if (collection === STORES.guestbook) return idbGet(STORES.guestbook, id)
      return getMeta(id, null)
    },
  }
}

export { STORES }
