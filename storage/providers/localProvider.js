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

const OPEN_TIMEOUT_MS = 1200
const OP_TIMEOUT_MS = 1500

let dbPromise = null
const memoryFallback = {
  albums: new Map(),
  guestbook: new Map(),
  meta: new Map(),
  media: new Map(),
  mediaKeys: new Map(),
}

function getFallbackKey(storeName, value) {
  if (!value || typeof value !== 'object') return undefined
  if (storeName === STORES.meta) return value.key
  if (storeName === STORES.media) return value.path
  return value.id
}

function openDB() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null)
      return
    }
    let settled = false
    const finish = (db) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (!db) dbPromise = null
      resolve(db)
    }
    const timer = setTimeout(() => {
      finish(null)
    }, OPEN_TIMEOUT_MS)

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
      req.onsuccess = () => {
        const db = req.result
        db.onversionchange = () => {
          try {
            db.close()
          } catch {
            // ignore
          }
          dbPromise = null
        }
        finish(db)
      }
      req.onerror = () => finish(null)
      req.onblocked = () => finish(null)
    } catch {
      finish(null)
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
    let settled = false
    const finish = (val) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(val)
    }
    const timer = setTimeout(() => {
      const map = memoryFallback[storeName]
      finish(map ? [...map.values()] : [])
    }, OP_TIMEOUT_MS)
    try {
      const tx = db.transaction(storeName, 'readonly')
      const req = tx.objectStore(storeName).getAll()
      req.onsuccess = () => finish(req.result || [])
      req.onerror = () => finish([])
      tx.onabort = () => finish([])
      tx.onerror = () => finish([])
    } catch {
      const map = memoryFallback[storeName]
      finish(map ? [...map.values()] : [])
    }
  })
}

export async function idbGet(storeName, key) {
  const db = await openDB()
  if (!db) {
    const map = memoryFallback[storeName]
    return map ? map.get(key) || null : null
  }
  return new Promise((resolve) => {
    let settled = false
    const finish = (val) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(val)
    }
    const timer = setTimeout(() => {
      const map = memoryFallback[storeName]
      finish(map ? map.get(key) || null : null)
    }, OP_TIMEOUT_MS)
    try {
      const tx = db.transaction(storeName, 'readonly')
      const req = tx.objectStore(storeName).get(key)
      req.onsuccess = () => finish(req.result || null)
      req.onerror = () => finish(null)
      tx.onabort = () => finish(null)
      tx.onerror = () => finish(null)
    } catch {
      const map = memoryFallback[storeName]
      finish(map ? map.get(key) || null : null)
    }
  })
}

export async function idbPut(storeName, value) {
  const map = memoryFallback[storeName]
  const fallbackWrite = () => {
    if (map) {
      const key = getFallbackKey(storeName, value)
      if (key !== undefined) map.set(key, value)
    }
  }
  const db = await openDB()
  if (!db) {
    fallbackWrite()
    return true
  }
  return new Promise((resolve, reject) => {
    let settled = false
    const finishOk = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(true)
    }
    const finishErr = (err) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      fallbackWrite()
      reject(err || new Error('Không thể lưu dữ liệu.'))
    }
    const timer = setTimeout(() => {
      fallbackWrite()
      finishOk()
    }, OP_TIMEOUT_MS)
    try {
      const tx = db.transaction(storeName, 'readwrite')
      tx.objectStore(storeName).put(value)
      tx.oncomplete = () => finishOk()
      tx.onabort = () => finishErr(tx.error || new Error('Giao dịch lưu dữ liệu bị hủy.'))
      tx.onerror = () => finishErr(tx.error || new Error('Không thể lưu dữ liệu.'))
    } catch {
      fallbackWrite()
      finishOk()
    }
  })
}

export async function idbDelete(storeName, key) {
  const map = memoryFallback[storeName]
  const fallbackDelete = () => {
    if (map) map.delete(key)
  }
  const db = await openDB()
  if (!db) {
    fallbackDelete()
    return true
  }
  return new Promise((resolve, reject) => {
    let settled = false
    const finishOk = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(true)
    }
    const finishErr = (err) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      fallbackDelete()
      reject(err || new Error('Không thể xóa dữ liệu.'))
    }
    const timer = setTimeout(() => {
      fallbackDelete()
      finishOk()
    }, OP_TIMEOUT_MS)
    try {
      const tx = db.transaction(storeName, 'readwrite')
      tx.objectStore(storeName).delete(key)
      tx.oncomplete = () => finishOk()
      tx.onabort = () => finishErr(tx.error || new Error('Giao dịch xóa dữ liệu bị hủy.'))
      tx.onerror = () => finishErr(tx.error || new Error('Không thể xóa dữ liệu.'))
    } catch {
      fallbackDelete()
      finishOk()
    }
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
