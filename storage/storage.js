// Cổng lưu trữ & bảo mật duy nhất của ứng dụng (Adapter Pattern).
// Giao diện tuyệt đối không gọi trực tiếp API của Firebase hay Cloudflare R2.
//
// API chuẩn hóa cho kho lưu trữ Cloudflare R2 / cục bộ:
//   - uploadMedia(file, options) -> { provider, path, url, isEncrypted, iv, mimeType, keyId, resourceType }
//   - deleteMedia(mediaOrUrl)    -> xóa tệp khỏi Cloudflare R2 (xác thực Firebase ID Token) hoặc cục bộ
//   - getMediaUrl(mediaRecord)   -> string (URL trực tiếp https://media.luukyniem.com/... hoặc Blob URL đã giải mã)
//   - saveRecord(data)           -> lưu bản ghi dữ liệu
//   - loadRecord(id)             -> đọc bản ghi dữ liệu

import {
  isCleanupWorkerConfigured,
  isMailWorkerConfigured,
  SECURITY_CONFIG,
} from '../config/security.js'
import { resolveActiveMediaProvider, STORAGE_CONFIG } from '../config/storage.js'
import {
  decryptMediaPayload,
  decryptTextPayload,
  deriveKeyFromPassword,
  encryptMediaPayload,
  encryptTextPayload,
  exportKeyBase64,
  generateOtpCode,
  generateRecoveryKey,
  generateSecureFileName,
  generateSecureId,
  generateStrongPassword,
  hashPasswordPbkdf2,
  sanitizeImage,
  sha256Hex,
} from '../core/crypto.js'
import { sanitizeUrl } from '../core/dom.js'
import {
  checkLockout,
  checkUploadQuota,
  clearFailedAttempts,
  enforceActionGuard,
  formatRemainingMs,
  getTodayKey,
  recordFailedAttempt,
} from '../core/guard.js'
import { createMediaRecord, isMediaRecord } from './mediaRecord.js'
import {
  createFirebaseProvider,
  getDailyFirestoreUsage,
  normalizeAlbumStyleObj as normalizeLocalStyleObj,
  decodeAlbumStyleCfg as decodeLocalStyleCfg,
  encodeAlbumStyleCfg as encodeLocalStyleCfg,
} from './providers/firebaseProvider.js'
import {
  getGlobalMeta,
  getMeta as rawGetMeta,
  idbDelete,
  idbGetAll,
  idbPut,
  setAccountNamespace as rawSetAccountNamespace,
  setGlobalMeta,
  setMeta as rawSetMeta,
  STORES,
  createLocalProvider,
} from './providers/localProvider.js'
import { createR2Provider } from './providers/r2Provider.js'

const objectUrlCache = new Map()
const inFlightMediaUrls = new Map()
const GLOBAL_META_KEYS = new Set(['skn_active_session_v1', 'skn_local_accounts_v1'])

function clearObjectUrlCache() {
  for (const url of objectUrlCache.values()) {
    try {
      if (typeof url === 'string' && url.startsWith('blob:')) URL.revokeObjectURL(url)
    } catch {
      // ignore
    }
  }
  objectUrlCache.clear()
  inFlightMediaUrls.clear()
}

function toTimestampMs(value, fallback = 0) {
  if (value == null) return fallback
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value?.toMillis === 'function') return value.toMillis()
  if (typeof value?.seconds === 'number') return value.seconds * 1000
  const parsed = Date.parse(String(value))
  return Number.isFinite(parsed) ? parsed : fallback
}

function extractReadableSyncError(err, fallback = 'Không thể đồng bộ dữ liệu Cloud.') {
  if (!err) return fallback
  const raw = err instanceof Error ? err.message : String(err)
  if (raw.startsWith('{') && raw.includes('"operationType"')) {
    try {
      const parsed = JSON.parse(raw)
      if (parsed?.error) return String(parsed.error)
    } catch {
      // keep raw
    }
  }
  return raw || fallback
}

export function createStorageAdapter(deps = {}) {
  const local = deps.local ?? createLocalProvider()
  const r2 = deps.r2 ?? createR2Provider(STORAGE_CONFIG.r2)
  const firebase = deps.firebase ?? createFirebaseProvider()
  const config = deps.config ?? STORAGE_CONFIG

  let seedData = deps.seedData || {
    members: [],
    links: [],
    albums: [],
    guestbook: [],
    sharedScopes: ['couple', 'family', 'friends', 'pets'],
  }

  let useCloudAuth = false
  let activeUid = null
  let isAdminSession = false
  let adminCheckedUid = null
  let lastSyncWarning = ''
  const knownCloudAlbumIds = new Set()

  function canAccessRemoteAdminQuotas() {
    return Boolean(useCloudAuth && activeUid && isAdminSession && adminCheckedUid === activeUid)
  }

  function canSyncOwnQuota(uid) {
    const target = String(uid || activeUid || '').trim()
    return Boolean(useCloudAuth && activeUid && target && target === String(activeUid).trim())
  }

  function getLastSyncWarning() {
    return lastSyncWarning
  }

  function clearLastSyncWarning() {
    lastSyncWarning = ''
  }

  function getMeta(key, fallback) {
    if (GLOBAL_META_KEYS.has(key)) return getGlobalMeta(key, fallback)
    return rawGetMeta(key, fallback)
  }

  function setMeta(key, value) {
    if (GLOBAL_META_KEYS.has(key)) return setGlobalMeta(key, value)
    return rawSetMeta(key, value)
  }

  function setAccountNamespace(accountKey) {
    rawSetAccountNamespace(accountKey)
    clearObjectUrlCache()
  }

  function configureSeeds(nextSeeds) {
    seedData = { ...seedData, ...nextSeeds }
  }

  function setCloudSession({ enabled, uid, isAdmin }) {
    const nextUid = uid || null
    const nextEnabled = Boolean(enabled)
    if (nextUid !== activeUid || !nextEnabled) {
      knownCloudAlbumIds.clear()
      isAdminSession = false
      adminCheckedUid = null
    }
    useCloudAuth = nextEnabled
    activeUid = nextUid
    if (useCloudAuth && activeUid && typeof isAdmin === 'boolean') {
      isAdminSession = isAdmin
      adminCheckedUid = activeUid
    }
    if (useCloudAuth && activeUid) {
      setAccountNamespace(activeUid)
    }
  }

  function getProviderByName(name) {
    if (name === 'r2') return r2
    return local
  }

  // ==========================================================
  // 1. API CHUẨN HÓA CLOUDFLARE R2 (Xác thực Firebase ID Token)
  // ==========================================================

  async function uploadMedia(file, options = {}) {
    if (!file) throw new Error('Chưa chọn tệp media.')
    const ownerUid = options.ownerUid || activeUid || (await getActiveMemberId())
    let workFile = file
    let width = options.width || 0
    let height = options.height || 0
    let sanitized = false

    const rawMime = options.mimeType || file.type || 'application/octet-stream'
    if (
      !options.skipSanitize &&
      rawMime.startsWith('image/') &&
      !rawMime.includes('svg')
    ) {
      try {
        const cleaned = await sanitizeImage(file, {
          maxDim: options.maxDim || 1920,
          quality: options.quality || 0.86,
        })
        workFile = cleaned.file || file
        width = cleaned.width || width
        height = cleaned.height || height
        sanitized = Boolean(cleaned.sanitized)
      } catch {
        // Fallback giữ nguyên file nếu canvas lỗi trong môi trường cũ
        workFile = file
      }
    }

    const mimeType = workFile.type || rawMime
    const fileSize = Number(workFile.size || file.size || 0)

    if (!options.skipQuotaCheck && ownerUid) {
      const quota = await getQuota(ownerUid)
      const qCheck = checkUploadQuota(quota, fileSize)
      if (!qCheck.allowed) {
        const err = new Error(qCheck.message)
        err.code = qCheck.code
        throw err
      }
    }

    const isEncrypted = Boolean(options.encrypt || options.visibility === 'encrypted')
    const preferredProvider = options.provider || resolveActiveMediaProvider(config)
    const allowedUids = Array.isArray(options.allowedUids) ? options.allowedUids : []

    let payloadToUpload = workFile
    let iv = ''
    let keyId = ''
    let keyBase64 = ''

    if (isEncrypted) {
      const encrypted = await encryptMediaPayload(workFile, mimeType)
      payloadToUpload = encrypted.cipherBlob
      iv = encrypted.iv
      keyBase64 = encrypted.keyBase64
      keyId = generateSecureId('mk', 24)
    }

    const getIdToken = options.getIdToken || (() => firebase.getIdToken())

    let uploaded
    if (preferredProvider === 'r2' && r2.isReady()) {
      uploaded = await r2.upload(payloadToUpload, {
        isEncrypted,
        mimeType,
        fileName: options.fileName || '',
        getIdToken,
      })
    } else {
      const ext = isEncrypted
        ? 'bin'
        : mimeType === 'image/webp'
          ? 'webp'
          : mimeType.startsWith('image/')
            ? 'jpg'
            : mimeType === 'video/webm'
              ? 'webm'
              : mimeType === 'video/quicktime'
                ? 'mov'
                : mimeType.startsWith('video/')
                  ? 'mp4'
                  : mimeType.startsWith('audio/')
                    ? 'webm'
                    : 'bin'
      const localPath = generateSecureFileName(ext)
      await local.saveMediaBinary(
        localPath,
        payloadToUpload,
        isEncrypted ? 'application/octet-stream' : mimeType,
      )
      uploaded = {
        provider: 'local',
        path: localPath,
        resourceType: isEncrypted
          ? 'raw'
          : mimeType.startsWith('image/')
            ? 'image'
            : mimeType.startsWith('video/') || mimeType.startsWith('audio/')
              ? 'video'
              : 'raw',
      }
    }

    if (isEncrypted && keyId && keyBase64) {
      const keyDoc = {
        id: keyId,
        provider: uploaded.provider,
        path: uploaded.path,
        keyBase64,
        iv,
        mimeType,
        allowedUids,
      }
      if (useCloudAuth && activeUid) {
        try {
          keyId = await firebase.saveMediaKey(keyDoc)
          await local.saveMediaKey({ ...keyDoc, id: keyId }).catch(() => {})
        } catch (err) {
          if (uploaded.provider === 'r2') {
            const detail = extractReadableSyncError(err, 'Lỗi quyền hoặc kết nối Firestore.')
            throw new Error(
              `Không thể lưu khóa giải mã lên Cloud nên chưa thể dùng ảnh này trên thiết bị khác (${detail}). Vui lòng thử lại.`,
            )
          }
          await local.saveMediaKey(keyDoc)
        }
      } else {
        await local.saveMediaKey(keyDoc)
      }
    }

    if (!options.skipQuotaCheck && ownerUid) {
      await recordUploadUsage(ownerUid, fileSize).catch(() => {})
    }

    return createMediaRecord({
      provider: uploaded.provider,
      path: uploaded.path,
      url: uploaded.url,
      isEncrypted,
      iv,
      keyId,
      mimeType,
      resourceType: uploaded.resourceType,
      width: uploaded.width || width,
      height: uploaded.height || height,
      sizeBytes: fileSize,
      sanitized,
    })
  }

  async function deleteMedia(mediaOrUrl, options = {}) {
    if (!mediaOrUrl) return { ok: false, skipped: true }
    const getIdToken = options.getIdToken || (() => firebase.getIdToken())
    const r2Base = String(config?.r2?.publicBaseUrl || '').replace(/\/+$/, '')

    if (typeof mediaOrUrl === 'string') {
      const rawUrl = mediaOrUrl.trim()
      if (!rawUrl || (r2Base && !rawUrl.startsWith(`${r2Base}/`))) {
        return { ok: false, skipped: true }
      }
      return r2.remove(rawUrl, { getIdToken })
    }

    if (mediaOrUrl.provider === 'r2') {
      const targetUrl = r2.buildUrl(mediaOrUrl)
      if (!targetUrl) return { ok: false, skipped: true }
      return r2.remove(targetUrl, { getIdToken })
    }

    if (mediaOrUrl.provider === 'local' && mediaOrUrl.path) {
      await idbDelete(STORES.media, mediaOrUrl.path)
      return { ok: true, provider: 'local' }
    }

    return { ok: false, skipped: true }
  }

  async function getMediaUrl(mediaRecord) {
    if (typeof mediaRecord === 'string') {
      return sanitizeUrl(mediaRecord)
    }
    if (!isMediaRecord(mediaRecord)) return ''

    const cacheKey = `${mediaRecord.provider}:${mediaRecord.path}:${mediaRecord.keyId || ''}`
    if (objectUrlCache.has(cacheKey)) return objectUrlCache.get(cacheKey)
    if (inFlightMediaUrls.has(cacheKey)) return inFlightMediaUrls.get(cacheKey)

    const resolvePromise = (async () => {
      // Trường hợp tệp CÔNG KHAI (Public)
      if (!mediaRecord.isEncrypted) {
        if (mediaRecord.provider === 'r2') {
          return r2.buildUrl(mediaRecord)
        }
        const blob = await local.loadMediaBinary(mediaRecord.path)
        if (!blob) return ''
        const url = URL.createObjectURL(blob)
        objectUrlCache.set(cacheKey, url)
        return url
      }

      // Trường hợp tệp RIÊNG TƯ / MÃ HÓA (Private Encrypted - AES-GCM)
      let keyRec = null
      let cloudKeyErr = null
      if (useCloudAuth && activeUid && mediaRecord.keyId) {
        try {
          keyRec = await firebase.loadMediaKey(mediaRecord.keyId)
          if (keyRec?.keyBase64) {
            await local.saveMediaKey({ ...keyRec, id: keyRec.id || mediaRecord.keyId }).catch(() => {})
          }
        } catch (err) {
          cloudKeyErr = err
          keyRec = null
        }
      }
      if (!keyRec && mediaRecord.keyId) {
        keyRec = await local.loadMediaKey(mediaRecord.keyId)
      }
      if (!keyRec?.keyBase64) {
        if (cloudKeyErr) {
          const detail = extractReadableSyncError(cloudKeyErr, 'Không tải được khóa giải mã từ Cloud.')
          throw new Error(`Không tải được khóa giải mã cho ảnh riêng tư (${detail}).`)
        }
        throw new Error('Không có quyền hoặc không tìm thấy khóa giải mã cho tệp riêng tư này.')
      }

      const providerImpl = getProviderByName(mediaRecord.provider)
      let cipherData
      try {
        cipherData =
          mediaRecord.provider === 'local'
            ? await local.loadMediaBinary(mediaRecord.path)
            : await providerImpl.fetchBinary(mediaRecord)
      } catch (err) {
        const detail = extractReadableSyncError(err, 'Không thể tải tệp ảnh mã hóa từ kho lưu trữ.')
        throw new Error(`Không tải được dữ liệu ảnh riêng tư (${detail}).`)
      }

      if (!cipherData) {
        throw new Error('Không tìm thấy dữ liệu tệp đã mã hóa.')
      }

      const decrypted = await decryptMediaPayload(cipherData, {
        keyBase64: keyRec.keyBase64,
        iv: mediaRecord.iv || keyRec.iv,
        mimeType: mediaRecord.mimeType || keyRec.mimeType,
      })

      const blobUrl = URL.createObjectURL(decrypted.blob)
      objectUrlCache.set(cacheKey, blobUrl)
      return blobUrl
    })()

    inFlightMediaUrls.set(cacheKey, resolvePromise)
    try {
      return await resolvePromise
    } finally {
      inFlightMediaUrls.delete(cacheKey)
    }
  }

  function normalizeCloudAlbumRecord(raw) {
    if (!raw || typeof raw !== 'object') return null
    const isSolo = raw.category === 'solo'
    const coverMedia =
      raw.coverMedia && typeof raw.coverMedia === 'object' && isMediaRecord(raw.coverMedia)
        ? raw.coverMedia
        : null
    const rawGallery = Array.isArray(raw.gallery) ? raw.gallery : []
    const gallery = rawGallery.map((ph) => {
      if (!ph || typeof ph !== 'object') return ph
      const mediaObj = ph.media && typeof ph.media === 'object' && isMediaRecord(ph.media) ? ph.media : null
      const rawSrc = typeof ph.src === 'string' && !ph.src.startsWith('blob:') ? ph.src.trim() : ''
      const mediaUrl = mediaObj && !mediaObj.isEncrypted ? r2.buildUrl(mediaObj) : ''
      return {
        ...ph,
        src: rawSrc || mediaUrl || '',
        media: mediaObj,
      }
    })
    const coverUrlFromMedia =
      raw.coverMedia?.url && !String(raw.coverMedia.url).startsWith('blob:')
        ? String(raw.coverMedia.url).trim()
        : coverMedia && !coverMedia.isEncrypted
          ? r2.buildUrl(coverMedia)
          : ''
    const firstValidSrc = gallery.find((ph) => ph?.src)?.src || ''
    const cover =
      (typeof raw.cover === 'string' && !raw.cover.startsWith('blob:') && raw.cover.trim()) ||
      coverUrlFromMedia ||
      firstValidSrc ||
      ''
    const allowedUids = isSolo
      ? []
      : Array.isArray(raw.allowedUids)
        ? raw.allowedUids
        : Array.isArray(raw.allowedMembers)
          ? raw.allowedMembers
          : []
    return {
      ...raw,
      cover,
      coverMedia,
      gallery,
      shareMode: isSolo ? 'private' : raw.shareMode || 'linked',
      allowedMembers: isSolo ? [] : allowedUids,
      allowedUids,
      allowPhotoReuse: isSolo ? false : raw.allowPhotoReuse !== false,
      mediaVisibility: isSolo
        ? 'encrypted'
        : raw.mediaVisibility || (coverMedia?.isEncrypted ? 'encrypted' : 'public'),
      createdAt: toTimestampMs(raw.createdAt, Date.now()),
      updatedAt: toTimestampMs(raw.updatedAt, toTimestampMs(raw.createdAt, Date.now())),
      cloudSynced: true,
    }
  }

  async function hydrateAlbumMedia(album) {
    if (!album || typeof album !== 'object') return album
    const mediaErrors = []
    const resolveSlot = async (rawSrc, mediaObj, label) => {
      const cleanRaw = typeof rawSrc === 'string' ? rawSrc.trim() : ''
      if (mediaObj && isMediaRecord(mediaObj)) {
        if (mediaObj.isEncrypted || mediaObj.provider === 'local') {
          try {
            const resolved = await getMediaUrl(mediaObj)
            if (resolved) return resolved
          } catch (err) {
            mediaErrors.push(err?.message || `Không thể giải mã ${label}.`)
            return ''
          }
        }
        const direct = r2.buildUrl(mediaObj)
        if (direct) return direct
      }
      if (cleanRaw && !cleanRaw.startsWith('blob:')) return cleanRaw
      return cleanRaw
    }

    const rawGallery = Array.isArray(album.gallery) ? album.gallery : []
    const gallery = await Promise.all(
      rawGallery.map(async (ph, idx) => {
        if (!ph || typeof ph !== 'object') return ph
        const resolvedSrc = await resolveSlot(ph.src, ph.media, `ảnh ${idx + 1}`)
        return {
          ...ph,
          remoteSrc: typeof ph.src === 'string' && !ph.src.startsWith('blob:') ? ph.src : ph.remoteSrc || '',
          src: resolvedSrc,
        }
      }),
    )

    let cover = await resolveSlot(album.cover, album.coverMedia, 'ảnh bìa')
    if (!cover && gallery[0]?.src) cover = gallery[0].src
    const result = { ...album, cover, gallery }
    if (mediaErrors.length) result.mediaErrors = [...new Set(mediaErrors)]
    return result
  }

  async function hydrateAlbumsMedia(albums) {
    if (!Array.isArray(albums)) return []
    return Promise.all(albums.map((a) => hydrateAlbumMedia(a)))
  }

  async function saveRecord(data, options = {}) {
    const id = String(options.id || data?.id || generateSecureId('rec', 24))
    const collection = options.collection || data?.collection || 'records'
    if (options.remote && useCloudAuth && activeUid) {
      return firebase.saveRecord(collection, id, data)
    }
    return local.saveRecord(id, { ...data, collection })
  }

  async function loadRecord(id, options = {}) {
    const collection = options.collection || 'records'
    if (options.remote && useCloudAuth && activeUid) {
      return firebase.loadRecord(collection, id)
    }
    return local.loadRecord(id, collection)
  }

  // ==========================================================
  // 2. XÁC THỰC & LIÊN KẾT GMAIL (ủy quyền qua Firebase Provider)
  // ==========================================================

  const authApi = {
    onAuthChange: (cb) => firebase.onAuthChange(cb),
    getCurrentAuthUser: () => firebase.getCurrentAuthUser(),
    getIdToken: (forceRefresh) => firebase.getIdToken(forceRefresh),
    signInWithGoogle: (meta) => firebase.signInWithGoogle(meta),
    consumeGoogleRedirectResult: () =>
      typeof firebase.consumeGoogleRedirectResult === 'function'
        ? firebase.consumeGoogleRedirectResult()
        : Promise.resolve({ user: null, pending: null, error: null }),
    registerWithPassword: (args) => firebase.registerWithPassword(args),
    signInWithPassword: (args) => firebase.signInWithPassword(args),
    linkGoogleAccount: (meta) => firebase.linkGoogleAccount(meta),
    getSignInMethodsForEmail: (email) =>
      typeof firebase.getSignInMethodsForEmail === 'function'
        ? firebase.getSignInMethodsForEmail(email)
        : Promise.resolve([]),
    sendPasswordResetEmail: (email) => firebase.sendPasswordResetEmail(email),
    verifyPasswordResetCode: (oobCode) => firebase.verifyPasswordResetCode(oobCode),
    confirmPasswordReset: (oobCode, newPassword) => firebase.confirmPasswordReset(oobCode, newPassword),
    changePassword: (cur, next) => firebase.changePassword(cur, next),
    signOut: () => firebase.signOut(),
    getUserProfile: (uid) => firebase.getUserProfile(uid),
    saveUserProfile: (profile) => firebase.saveUserProfile(profile),
    registerDirectoryEntry: (id, meta) => firebase.registerDirectoryEntry(id, meta),
    syncAuthHint: (args) =>
      typeof firebase.syncAuthHint === 'function' ? firebase.syncAuthHint(args) : Promise.resolve(null),
    findAccountByIdentifier: (id) => firebase.findAccountByIdentifier(id),
    listLinksForUser: (uid) => firebase.listLinksForUser(uid),
    createLinkInvite: (args) => firebase.createLinkInvite(args),
  }

  // ==========================================================
  // 2B. ADMIN QUOTAS, VÒNG ĐỜI & DỌN RÁC CÓ KIỂM SOÁT (Lớp 3)
  // ==========================================================

  const LOCAL_QUOTAS_KEY = 'adminQuotas_v1'
  const LOCAL_PRIVATE_ROOMS_KEY = 'privateRooms_v1'
  const LOCAL_OTP_STORE_KEY = 'passwordResetOtp_v1'

  function createDefaultQuotaRecord(uid, meta = {}) {
    const now = Date.now()
    return {
      uid,
      username: String(meta.username || uid).trim().toLowerCase().slice(0, 40),
      email: String(meta.email || meta.linkedGmail || '').trim().toLowerCase().slice(0, 120),
      storageUsedBytes: Math.max(0, Number(meta.storageUsedBytes || 0)),
      storageLimitBytes:
        Number(meta.storageLimitBytes) || SECURITY_CONFIG.quotas.defaultStorageLimitBytes,
      dailyUploadCount: Math.max(0, Number(meta.dailyUploadCount || 0)),
      dailyUploadLimit:
        Number(meta.dailyUploadLimit) || SECURITY_CONFIG.quotas.defaultDailyUploadLimit,
      dailyUploadDate: meta.dailyUploadDate || getTodayKey(now),
      trafficViews: Math.max(0, Number(meta.trafficViews || 0)),
      allowedModes: Array.isArray(meta.allowedModes)
        ? [...meta.allowedModes]
        : [...SECURITY_CONFIG.manageableModes],
      status: ['active', 'suspended', 'trash'].includes(meta.status) ? meta.status : 'active',
      deletedAt: meta.deletedAt ?? null,
      createdAt: meta.createdAt || now,
      lastActiveAt: meta.lastActiveAt || now,
      updatedAt: meta.updatedAt || now,
    }
  }

  async function loadLocalQuotasMap() {
    const saved = await getMeta(LOCAL_QUOTAS_KEY, null)
    const map = saved && typeof saved === 'object' ? { ...saved } : {}
    // Tự động đồng bộ danh sách tài khoản local/seed để Admin xem được ngay ở chế độ local fallback
    const members = await getMembers()
    let dirty = false
    for (const m of members) {
      if (!m?.id) continue
      if (!map[m.id]) {
        map[m.id] = createDefaultQuotaRecord(m.id, {
          username: m.username || m.id,
          email: m.gmail || '',
          storageUsedBytes: 0,
          trafficViews: m.id === 'member-a' ? 12 : 3,
        })
        dirty = true
      }
    }
    if (dirty) await setMeta(LOCAL_QUOTAS_KEY, map)
    return map
  }

  async function saveLocalQuotasMap(map) {
    await setMeta(LOCAL_QUOTAS_KEY, map)
    return map
  }

  async function getQuota(uid) {
    const targetUid = String(uid || activeUid || '').trim()
    if (!targetUid) return createDefaultQuotaRecord('anon')
    if (canAccessRemoteAdminQuotas() || canSyncOwnQuota(targetUid)) {
      try {
        const remote = await firebase.getAdminQuota(targetUid)
        if (remote) return remote
      } catch {
        // fallback local
      }
    }
    const map = await loadLocalQuotasMap()
    return map[targetUid] || createDefaultQuotaRecord(targetUid)
  }

  async function ensureQuota(userMeta = {}) {
    const targetUid = String(userMeta.uid || activeUid || '').trim()
    if (!targetUid) return createDefaultQuotaRecord('anon', userMeta)
    if (canAccessRemoteAdminQuotas() || canSyncOwnQuota(targetUid)) {
      try {
        const remote = await firebase.ensureAdminQuota({ ...userMeta, uid: targetUid })
        if (remote) return remote
      } catch {
        // fallback local
      }
    }
    const map = await loadLocalQuotasMap()
    if (!map[targetUid]) {
      map[targetUid] = createDefaultQuotaRecord(targetUid, userMeta)
      await saveLocalQuotasMap(map)
    } else if (userMeta.email || userMeta.username) {
      map[targetUid] = {
        ...map[targetUid],
        username: userMeta.username || map[targetUid].username,
        email: userMeta.email || map[targetUid].email,
        lastActiveAt: Date.now(),
      }
      await saveLocalQuotasMap(map)
    }
    return map[targetUid]
  }

  async function recordUploadUsage(uid, addedBytes) {
    const targetUid = String(uid || activeUid || '').trim()
    const current = await getQuota(targetUid)
    const today = getTodayKey()
    const nextDailyCount =
      current.dailyUploadDate === today ? Number(current.dailyUploadCount || 0) + 1 : 1
    const baseUsed = Math.max(0, Number(current.storageUsedBytes || 0))
    const limitBytes = Math.max(
      baseUsed,
      Number(current.storageLimitBytes) || SECURITY_CONFIG.quotas.defaultStorageLimitBytes,
    )
    const nextUsed = Math.min(limitBytes, baseUsed + Math.max(0, Number(addedBytes || 0)))

    if (canAccessRemoteAdminQuotas() || canSyncOwnQuota(targetUid)) {
      try {
        await firebase.updateAdminQuota(
          targetUid,
          {
            storageUsedBytes: nextUsed,
            dailyUploadCount: nextDailyCount,
            dailyUploadDate: today,
          },
          { asAdmin: false },
        )
        return { storageUsedBytes: nextUsed, dailyUploadCount: nextDailyCount, dailyUploadDate: today }
      } catch {
        // fallback local
      }
    }
    const map = await loadLocalQuotasMap()
    map[targetUid] = {
      ...(map[targetUid] || createDefaultQuotaRecord(targetUid)),
      storageUsedBytes: nextUsed,
      dailyUploadCount: nextDailyCount,
      dailyUploadDate: today,
      lastActiveAt: Date.now(),
      updatedAt: Date.now(),
    }
    await saveLocalQuotasMap(map)
    return map[targetUid]
  }

  async function listQuotasPage({ limitCount = 200, cursor = null } = {}) {
    if (canAccessRemoteAdminQuotas()) {
      try {
        if (typeof firebase.listAdminQuotasPage === 'function') {
          const res = await firebase.listAdminQuotasPage({ limitCount, cursor })
          if (res && Array.isArray(res.items)) return res
        }
        const list = await firebase.listAdminQuotas()
        if (Array.isArray(list)) return { items: list, nextCursor: null, hasMore: false }
      } catch {
        // fallback local
      }
    }
    const map = await loadLocalQuotasMap()
    return { items: Object.values(map), nextCursor: null, hasMore: false }
  }

  async function listQuotas() {
    const res = await listQuotasPage({ limitCount: 200, cursor: null })
    return res.items
  }

  async function updateQuota(uid, patch = {}, { asAdmin = true } = {}) {
    const targetUid = String(uid || '').trim()
    if (!targetUid) throw new Error('Thiếu mã tài khoản.')
    const canRemote = asAdmin
      ? canAccessRemoteAdminQuotas()
      : canAccessRemoteAdminQuotas() || canSyncOwnQuota(targetUid)
    if (canRemote) {
      try {
        await firebase.updateAdminQuota(targetUid, patch, { asAdmin })
      } catch {
        // fallback local để không mất thao tác khi offline
      }
    }
    const map = await loadLocalQuotasMap()
    const existing = map[targetUid] || createDefaultQuotaRecord(targetUid)
    const next = {
      ...existing,
      ...patch,
      uid: targetUid,
      updatedAt: Date.now(),
    }
    map[targetUid] = next
    await saveLocalQuotasMap(map)
    return next
  }

  async function suspendAccount(uid) {
    return updateQuota(uid, { status: 'suspended', deletedAt: null }, { asAdmin: true })
  }

  async function restoreAccount(uid) {
    return updateQuota(uid, { status: 'active', deletedAt: null, deletionSource: '' }, { asAdmin: true })
  }

  async function softDeleteAccount(uid, now = Date.now(), source = 'admin') {
    const cleanSource = source === 'user_request' ? 'user_request' : 'admin'
    return updateQuota(uid, { status: 'trash', deletedAt: now, deletionSource: cleanSource }, { asAdmin: true })
  }

  async function requestAccountDeletion(uid, now = Date.now()) {
    const targetUid = String(uid || activeUid || '').trim()
    if (!targetUid) throw new Error('Thiếu mã tài khoản.')
    const allowedRemote = canAccessRemoteAdminQuotas() || canSyncOwnQuota(targetUid)
    if (useCloudAuth && activeUid && !allowedRemote) {
      return {
        ok: false,
        skippedRemote: true,
        requiresAdmin: true,
        message:
          'Để xóa vĩnh viễn tài khoản và dữ liệu trên Cloud, vui lòng liên hệ quản trị viên để được hỗ trợ.',
      }
    }
    if (allowedRemote) {
      await firebase.requestAccountDeletion(targetUid, now)
    }
    const map = await loadLocalQuotasMap()
    const existing = map[targetUid] || createDefaultQuotaRecord(targetUid)
    const next = {
      ...existing,
      uid: targetUid,
      status: 'trash',
      deletedAt: now,
      deletionSource: 'user_request',
      updatedAt: Date.now(),
    }
    map[targetUid] = next
    await saveLocalQuotasMap(map)
    return next
  }

  async function recordTrafficView(uid) {
    const targetUid = String(uid || activeUid || '').trim()
    if (!targetUid) return 0
    if (canAccessRemoteAdminQuotas() || canSyncOwnQuota(targetUid)) {
      try {
        const count = await firebase.incrementTrafficViews(targetUid)
        if (typeof count === 'number') return count
      } catch {
        // fallback local
      }
    }
    const map = await loadLocalQuotasMap()
    const rec = map[targetUid] || createDefaultQuotaRecord(targetUid)
    rec.trafficViews = Number(rec.trafficViews || 0) + 1
    rec.lastActiveAt = Date.now()
    rec.updatedAt = Date.now()
    map[targetUid] = rec
    await saveLocalQuotasMap(map)
    return rec.trafficViews
  }

  function isTrashExpired(item, now = Date.now()) {
    if (!item || item.status !== 'trash' || !item.deletedAt) return false
    const deletedMs =
      typeof item.deletedAt?.toMillis === 'function'
        ? item.deletedAt.toMillis()
        : Number(item.deletedAt)
    if (!Number.isFinite(deletedMs) || deletedMs <= 0) return false
    const retentionMs = SECURITY_CONFIG.trashRetentionDays * 24 * 60 * 60 * 1000
    return now - deletedMs >= retentionMs
  }

  async function getExpiredTrashItems(now = Date.now()) {
    const list = await listQuotas()
    return list.filter((item) => isTrashExpired(item, now))
  }

  async function runExpiredTrashCleanup(options = {}) {
    const now = options.now ?? Date.now()
    const expired = await getExpiredTrashItems(now)
    if (!expired.length) {
      return { ok: true, cleanedCount: 0, mode: 'noop', message: 'Chưa có mục rác nào quá hạn 30 ngày.' }
    }

    if (isCleanupWorkerConfigured()) {
      const res = await fetch(SECURITY_CONFIG.workers.cleanupEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'cleanup_expired_trash',
          uids: expired.map((x) => x.uid),
          retentionDays: SECURITY_CONFIG.trashRetentionDays,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || 'Worker dọn dẹp trả về lỗi.')
      }
      return {
        ok: true,
        cleanedCount: Number(data.cleanedCount ?? expired.length),
        mode: 'worker',
        message: `Đã gửi lệnh dọn dẹp ${expired.length} mục quá hạn 30 ngày qua Worker.`,
      }
    }

    if (useCloudAuth && !options.allowLocalCleanup) {
      return {
        ok: false,
        cleanedCount: 0,
        mode: 'worker_required',
        expiredUids: expired.map((x) => x.uid),
        message:
          'Cloud Firestore đã khóa xóa cứng từ trình duyệt (allow delete: if false). Hãy gắn cleanupEndpoint Worker trong config/security.js để dọn vĩnh viễn.',
      }
    }

    // Chế độ localProvider fallback: chỉ dọn mục local đã quá hạn 30 ngày trong thùng rác
    const map = await loadLocalQuotasMap()
    const expiredSet = new Set(expired.map((x) => x.uid))
    let cleaned = 0
    for (const uid of expiredSet) {
      if (map[uid] && isTrashExpired(map[uid], now)) {
        delete map[uid]
        cleaned += 1
      }
    }
    await saveLocalQuotasMap(map)
    return {
      ok: true,
      cleanedCount: cleaned,
      mode: 'local',
      message: `Đã dọn sạch ${cleaned} tài khoản rác cục bộ quá hạn 30 ngày.`,
    }
  }

  async function checkIsServerAdmin() {
    if (!firebase?.checkIsServerAdmin) return false
    try {
      const ok = Boolean(await firebase.checkIsServerAdmin())
      if (activeUid) {
        isAdminSession = ok
        adminCheckedUid = activeUid
      }
      return ok
    } catch {
      if (activeUid) {
        isAdminSession = false
        adminCheckedUid = activeUid
      }
      return false
    }
  }

  const adminApi = {
    getQuota,
    ensureQuota,
    listQuotas,
    listQuotasPage,
    checkIsServerAdmin,
    isAdminSession: () => canAccessRemoteAdminQuotas(),
    updateQuota,
    suspendAccount,
    restoreAccount,
    softDeleteAccount,
    requestAccountDeletion,
    recordTrafficView,
    isTrashExpired,
    getExpiredTrashItems,
    runExpiredTrashCleanup,
    getDailyFirestoreUsage: (now, store) => getDailyFirestoreUsage(now, store),
  }

  // ==========================================================
  // 2C. PHÒNG RIÊNG TƯ MÃ HÓA ZERO-KNOWLEDGE (PBKDF2 + AES-GCM)
  // ==========================================================

  async function createEncryptedRoom({ payload, password, mediaRefs = [], albumId = '' }) {
    if (!password || String(password).length < 6) {
      throw new Error('Mật khẩu phòng riêng tư cần tối thiểu 6 ký tự.')
    }
    const id = albumId || generateSecureId('prv', 24)
    const recoveryKey = generateRecoveryKey()
    const mainDerived = await deriveKeyFromPassword(password)
    const mainKeyBase64 = await exportKeyBase64(mainDerived.key)
    const encryptedContent = await encryptTextPayload(payload, {
      key: mainDerived.key,
      salt: mainDerived.salt,
    })
    const recoveryDerived = await deriveKeyFromPassword(recoveryKey)
    const recoveryWrappedKey = await encryptTextPayload(mainKeyBase64, {
      key: recoveryDerived.key,
      salt: recoveryDerived.salt,
    })

    const envelope = {
      id,
      ownerId: activeUid || (await getActiveMemberId()),
      ciphertext: encryptedContent.ciphertext,
      iv: encryptedContent.iv,
      salt: mainDerived.salt,
      recoveryWrappedKey,
      mediaRefs,
      status: 'active',
      deletedAt: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }

    if (useCloudAuth && activeUid) {
      try {
        await firebase.savePrivateAlbum(id, envelope)
      } catch {
        // fallback local
      }
    }
    const rooms = (await getMeta(LOCAL_PRIVATE_ROOMS_KEY, {})) || {}
    rooms[id] = envelope
    await setMeta(LOCAL_PRIVATE_ROOMS_KEY, rooms)

    // Recovery Key chỉ trả về đúng 1 lần cho người tạo lưu trữ, tuyệt đối không lưu thô vào DB
    return { id, recoveryKey, envelope: { ...envelope, hasRecoveryKey: true } }
  }

  async function loadEncryptedRoomEnvelope(albumId) {
    if (useCloudAuth && activeUid) {
      try {
        const remote = await firebase.loadPrivateAlbum(albumId)
        if (remote) return remote
      } catch {
        // fallback local
      }
    }
    const rooms = (await getMeta(LOCAL_PRIVATE_ROOMS_KEY, {})) || {}
    return rooms[albumId] || null
  }

  async function unlockEncryptedRoom(albumId, password) {
    const lockScope = `room:${albumId}`
    const lock = checkLockout(lockScope)
    if (lock.locked) {
      throw new Error(`Phòng đang tạm khóa do nhập sai nhiều lần. Thử lại sau ${formatRemainingMs(lock.remainingMs)}.`)
    }
    const envelope = await loadEncryptedRoomEnvelope(albumId)
    if (!envelope) throw new Error('Không tìm thấy phòng riêng tư này.')
    try {
      const plain = await decryptTextPayload(envelope, { password })
      clearFailedAttempts(lockScope)
      try {
        return JSON.parse(plain)
      } catch {
        return plain
      }
    } catch {
      const fail = recordFailedAttempt(lockScope)
      throw new Error(
        fail.locked
          ? `Nhập sai quá số lần quy định. Đã khóa tạm ${formatRemainingMs(fail.remainingMs)}.`
          : `Mật khẩu không đúng. Còn ${fail.remainingAttempts} lần thử.`,
      )
    }
  }

  async function unlockWithRecoveryKey(albumId, recoveryKey) {
    const lockScope = `room:${albumId}`
    const lock = checkLockout(lockScope)
    if (lock.locked) {
      throw new Error(`Phòng đang tạm khóa. Thử lại sau ${formatRemainingMs(lock.remainingMs)}.`)
    }
    const envelope = await loadEncryptedRoomEnvelope(albumId)
    if (!envelope?.recoveryWrappedKey?.ciphertext) {
      throw new Error('Phòng này chưa có gói mã khôi phục.')
    }
    try {
      const mainKeyBase64 = await decryptTextPayload(envelope.recoveryWrappedKey, {
        password: String(recoveryKey || '').trim().toUpperCase(),
      })
      const plain = await decryptTextPayload(envelope, { keyBase64: mainKeyBase64 })
      clearFailedAttempts(lockScope)
      try {
        return JSON.parse(plain)
      } catch {
        return plain
      }
    } catch {
      const fail = recordFailedAttempt(lockScope)
      throw new Error(
        fail.locked
          ? `Nhập sai quá số lần quy định. Đã khóa tạm ${formatRemainingMs(fail.remainingMs)}.`
          : `Mã khôi phục không hợp lệ. Còn ${fail.remainingAttempts} lần thử.`,
      )
    }
  }

  const privateRoomsApi = {
    createEncryptedRoom,
    loadEncryptedRoomEnvelope,
    unlockEncryptedRoom,
    unlockWithRecoveryKey,
  }

  // ==========================================================
  // 2D. KHÔI PHỤC MẬT KHẨU 4 BƯỚC (OTP 6 SỐ + MẬT KHẨU MẠNH 12 KÝ TỰ)
  // ==========================================================

  async function requestPasswordResetOtp(gmailInput, options = {}) {
    const cleanEmail = String(gmailInput || '').trim().toLowerCase()
    if (!/^[a-z0-9._%+-]+@gmail\.com$/.test(cleanEmail)) {
      throw new Error('Vui lòng nhập đúng địa chỉ Gmail đã liên kết (@gmail.com).')
    }
    const guard = await enforceActionGuard('otpSend', {
      actorKey: cleanEmail,
      humanToken: options.humanToken,
      now: options.now,
    })
    if (!guard.allowed) {
      const err = new Error(guard.message)
      err.code = guard.code
      throw err
    }

    const now = options.now ?? Date.now()
    const otp = generateOtpCode()
    const otpHash = await sha256Hex(`${cleanEmail}:${otp}`)
    const expiresAt = now + SECURITY_CONFIG.rateLimits.otpExpiryMs

    const store = (await getMeta(LOCAL_OTP_STORE_KEY, {})) || {}
    store[cleanEmail] = {
      otpHash,
      expiresAt,
      attempts: 0,
      verified: false,
      createdAt: now,
    }
    await setMeta(LOCAL_OTP_STORE_KEY, store)

    if (isMailWorkerConfigured()) {
      const res = await fetch(SECURITY_CONFIG.workers.mailEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_otp',
          email: cleanEmail,
          otp,
          expiresInMinutes: Math.round(SECURITY_CONFIG.rateLimits.otpExpiryMs / 60000),
        }),
      })
      if (!res.ok) throw new Error('Không gửi được email OTP qua máy chủ thư.')
      return { ok: true, email: cleanEmail, expiresAt, simulated: false }
    }

    throw new Error('Dịch vụ gửi mã OTP chưa được cấu hình. Vui lòng dùng tính năng gửi liên kết đặt lại mật khẩu qua Firebase.')
  }

  async function verifyPasswordResetOtp(gmailInput, otpInput, options = {}) {
    const cleanEmail = String(gmailInput || '').trim().toLowerCase()
    const cleanOtp = String(otpInput || '').replace(/\D/g, '').slice(0, 6)
    const now = options.now ?? Date.now()

    const guard = await enforceActionGuard('otpVerify', {
      actorKey: cleanEmail,
      checkCooldown: true,
      requireHuman: false,
      now,
    })
    if (!guard.allowed) {
      throw new Error(guard.message)
    }

    const store = (await getMeta(LOCAL_OTP_STORE_KEY, {})) || {}
    const record = store[cleanEmail]
    if (!record) {
      throw new Error('Chưa có yêu cầu mã OTP nào cho Gmail này. Vui lòng gửi mã trước.')
    }
    if (record.expiresAt < now) {
      delete store[cleanEmail]
      await setMeta(LOCAL_OTP_STORE_KEY, store)
      throw new Error('Mã OTP đã hết hạn (quá 5 phút). Vui lòng bấm gửi lại mã mới.')
    }

    const expectedHash = await sha256Hex(`${cleanEmail}:${cleanOtp}`)
    if (cleanOtp.length !== 6 || expectedHash !== record.otpHash) {
      record.attempts = (record.attempts || 0) + 1
      store[cleanEmail] = record
      await setMeta(LOCAL_OTP_STORE_KEY, store)
      const fail = recordFailedAttempt(`otpVerify:${cleanEmail}`, now)
      throw new Error(
        fail.locked
          ? `Nhập sai OTP quá 5 lần. Đã khóa tạm ${formatRemainingMs(fail.remainingMs)}.`
          : `Mã OTP chưa đúng. Còn ${fail.remainingAttempts} lần thử.`,
      )
    }

    clearFailedAttempts(`otpVerify:${cleanEmail}`)
    record.verified = true
    record.verifiedAt = now
    store[cleanEmail] = record
    await setMeta(LOCAL_OTP_STORE_KEY, store)
    return { ok: true, email: cleanEmail, verified: true }
  }

  async function completePasswordReset(gmailInput, options = {}) {
    const cleanEmail = String(gmailInput || '').trim().toLowerCase()
    const store = (await getMeta(LOCAL_OTP_STORE_KEY, {})) || {}
    const record = store[cleanEmail]
    if (!record?.verified) {
      throw new Error('Vui lòng xác minh mã OTP trước khi cấp mật khẩu mới.')
    }

    const newPassword = generateStrongPassword(12)
    // Chỉ lưu bản băm PBKDF2-SHA256 có muối — tuyệt đối không lưu mật khẩu thô vào DB
    const passwordHash = await hashPasswordPbkdf2(newPassword)

    // Cập nhật bản băm tài khoản cục bộ nếu có tài khoản khớp Gmail (khớp khóa skn_local_accounts_v1 của auth.js)
    const savedList = await getMeta('skn_local_accounts_v1', [])
    const localAccounts = Array.isArray(savedList) ? savedList : []
    let updatedLocal = false
    const nextAccounts = localAccounts.map((acc) => {
      if (String(acc?.linkedGmail || acc?.email || '').trim().toLowerCase() === cleanEmail) {
        updatedLocal = true
        return {
          ...acc,
          passwordHash: passwordHash.hash,
          passwordSalt: passwordHash.salt,
          passwordIterations: passwordHash.iterations,
          passwordAlgo: 'pbkdf2-v2',
          passwordUpdatedAt: Date.now(),
        }
      }
      return acc
    })
    if (updatedLocal) {
      await setMeta('skn_local_accounts_v1', nextAccounts)
    }

    // Xóa bản ghi OTP đã dùng
    delete store[cleanEmail]
    await setMeta(LOCAL_OTP_STORE_KEY, store)

    if (isMailWorkerConfigured()) {
      await fetch(SECURITY_CONFIG.workers.mailEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_new_password',
          email: cleanEmail,
          newPassword,
        }),
      })
      return { ok: true, email: cleanEmail, simulated: false, updatedLocal }
    }

    throw new Error('Dịch vụ gửi mật khẩu qua email chưa được cấu hình. Vui lòng dùng tính năng gửi liên kết đặt lại mật khẩu qua Firebase.')
  }

  const recoveryApi = {
    requestPasswordResetOtp,
    verifyPasswordResetOtp,
    completePasswordReset,
  }

  // ==========================================================
  // 3. API MIỀN LƯU KỶ NIỆM (Giữ nguyên 100% hành vi hiện tại)
  // ==========================================================

  const SCHEMA_VERSION = 3

  function getSharedScopes() {
    return seedData.sharedScopes || ['couple', 'family', 'friends', 'pets']
  }

  async function ensureSchemaV3() {
    const version = Number(await getMeta('schemaVersion', 0))
    if (version >= SCHEMA_VERSION) return

    const savedMembers = await getMeta('members', null)
    if (Array.isArray(savedMembers) && savedMembers.length) {
      const hasD = savedMembers.some((m) => m.id === 'member-d')
      if (!hasD) {
        const seedD = (seedData.members || []).find((m) => m.id === 'member-d')
        if (seedD) {
          savedMembers.push(structuredClone(seedD))
          await setMeta('members', savedMembers)
        }
      }
    }

    const savedLinks = await getMeta('links', null)
    const scopes = getSharedScopes()
    const hasUnscoped =
      Array.isArray(savedLinks) && savedLinks.some((l) => !l || !scopes.includes(l.scope))
    if (hasUnscoped || !Array.isArray(savedLinks)) {
      await setMeta('links', structuredClone(seedData.links || []))
    }

    const savedAlbums = await idbGetAll(STORES.albums)
    for (const album of savedAlbums) {
      if (album && album.category === 'solo') {
        if (album.shareMode !== 'private' || album.allowPhotoReuse !== false) {
          await idbPut(STORES.albums, {
            ...album,
            shareMode: 'private',
            allowedMembers: [],
            allowPhotoReuse: false,
          })
        }
      }
    }

    await setMeta('schemaVersion', SCHEMA_VERSION)
  }

  async function getMembers() {
    await ensureSchemaV3()
    const saved = await getMeta('members', null)
    return Array.isArray(saved) && saved.length ? saved : structuredClone(seedData.members || [])
  }

  async function saveMembers(members) {
    return setMeta('members', members)
  }

  async function addMember({ name, role = 'Gia đình', code, gmail = '', username = '', id = '' }) {
    const list = await getMembers()
    const cleanName = String(name || '').trim().slice(0, 40)
    if (!cleanName) throw new Error('Vui lòng nhập tên thành viên.')
    const fallbackCode = cleanName.charAt(0).toUpperCase()
    const memberCode = String(code || fallbackCode).trim().toUpperCase().slice(0, 2) || fallbackCode
    const palette = ['#ff5b36', '#1039a5', '#114b3c', '#7d112a', '#8c5a00', '#3d348b']
    const member = {
      id: id || generateSecureId('member', 22),
      code: memberCode,
      name: cleanName,
      role: String(role || 'Gia đình').trim().slice(0, 32),
      accent: palette[list.length % palette.length],
      gmail: String(gmail || '').trim().toLowerCase(),
      username: String(username || '').trim().toLowerCase(),
    }
    list.push(member)
    await saveMembers(list)
    return { member, members: list }
  }

  async function getActiveMemberId() {
    const fallbackId = seedData.members?.[0]?.id || 'member-a'
    const id = await getMeta('activeMemberId', fallbackId)
    const list = await getMembers()
    return list.some((m) => m.id === id) ? id : list[0]?.id || fallbackId
  }

  async function setActiveMemberId(id) {
    return setMeta('activeMemberId', id)
  }

  async function getLinks() {
    await ensureSchemaV3()
    const scopes = getSharedScopes()
    const saved = await getMeta('links', null)
    if (!Array.isArray(saved)) return structuredClone(seedData.links || [])
    return saved.filter((l) => l && scopes.includes(l.scope))
  }

  async function saveLinks(links) {
    return setMeta('links', links)
  }

  function normalizeScope(scope) {
    return getSharedScopes().includes(scope) ? scope : null
  }

  function linkKey(scope, id1, id2) {
    return `${scope}-${[id1, id2].sort().join('__')}`
  }

  function areLinked(links, scope, id1, id2) {
    const cleanScope = normalizeScope(scope)
    if (!cleanScope) return false
    if (id1 === id2) return true
    return links.some(
      (l) =>
        l.scope === cleanScope &&
        l.status === 'accepted' &&
        ((l.a === id1 && l.b === id2) || (l.a === id2 && l.b === id1)),
    )
  }

  function getLinkBetween(links, scope, id1, id2) {
    const cleanScope = normalizeScope(scope)
    if (!cleanScope) return null
    return (
      links.find(
        (l) =>
          l.scope === cleanScope &&
          ((l.a === id1 && l.b === id2) || (l.a === id2 && l.b === id1)),
      ) || null
    )
  }

  async function requestLink(scope, fromId, toId) {
    const cleanScope = normalizeScope(scope)
    if (!cleanScope) throw new Error('Không thể liên kết trong ngăn Bản thân.')
    const links = await getLinks()
    const existing = getLinkBetween(links, cleanScope, fromId, toId)
    if (existing) {
      if (existing.status === 'pending' && existing.requestedBy !== fromId) {
        existing.status = 'accepted'
        await saveLinks(links)
      }
      return links
    }
    const [a, b] = [fromId, toId].sort()
    links.push({
      id: 'link-' + linkKey(cleanScope, a, b),
      scope: cleanScope,
      a,
      b,
      status: 'pending',
      requestedBy: fromId,
    })
    await saveLinks(links)
    return links
  }

  async function acceptLink(linkId) {
    const links = await getLinks()
    const target = links.find((l) => l.id === linkId)
    if (target) target.status = 'accepted'
    await saveLinks(links)
    return links
  }

  async function removeLink(linkId) {
    const links = (await getLinks()).filter((l) => l.id !== linkId)
    await saveLinks(links)
    return links
  }

  async function getHiddenMap() {
    const saved = await getMeta('hiddenByMember', null)
    return saved && typeof saved === 'object' ? saved : {}
  }

  async function setAlbumHiddenForMember(memberId, albumId, hidden) {
    const map = await getHiddenMap()
    const set = new Set(Array.isArray(map[memberId]) ? map[memberId] : [])
    if (hidden) set.add(albumId)
    else set.delete(albumId)
    map[memberId] = [...set]
    await setMeta('hiddenByMember', map)
    return map
  }

  function canMemberAccessAlbum(album, viewerId, links, extraViewerUid = null) {
    if (!album) return false
    const ownerId = album.ownerId || seedData.members?.[0]?.id || 'member-a'
    const viewerUid = extraViewerUid || (useCloudAuth ? activeUid : null)
    if (ownerId === viewerId) return true
    if (viewerUid && ownerId === viewerUid) return true
    if (album.category === 'solo') return false
    const mode = album.shareMode || 'linked'
    if (mode === 'private') return false
    if (!getSharedScopes().includes(album.category)) return false
    if (viewerUid && Array.isArray(album.allowedUids) && album.allowedUids.includes(viewerUid)) {
      return true
    }
    if (!areLinked(links, album.category, ownerId, viewerId)) return false
    if (mode === 'linked') return true
    if (mode === 'selected') {
      const allowed = Array.isArray(album.allowedMembers) ? album.allowedMembers : []
      return allowed.includes(viewerId) || Boolean(viewerUid && allowed.includes(viewerUid))
    }
    return false
  }

  function isAlbumHiddenForMember(albumId, viewerId, hiddenMap) {
    const list = hiddenMap?.[viewerId]
    return Array.isArray(list) && list.includes(albumId)
  }

  async function getDeletedSeedIds() {
    const rec = await getMeta('deletedSeeds', [])
    return Array.isArray(rec) ? rec : []
  }

  function getSampleAlbums() {
    const seeds = seedData.albums || []
    return seeds.map((s) => ({
      ...structuredClone(s),
      isSeed: true,
      isSample: true,
    }))
  }

  function getSampleGuestbook() {
    return (seedData.guestbook || []).map((item) => ({
      ...structuredClone(item),
      isSample: true,
    }))
  }

  function hasUnsyncedLocalMedia(album) {
    const isLocalUrl = (val) => {
      const s = String(val || '').trim()
      if (!s) return false
      return s.startsWith('blob:') || (s.startsWith('data:') && s.length > 2000)
    }
    if (isLocalUrl(album?.cover)) return true
    if (album?.coverMedia?.provider === 'local' || isLocalUrl(album?.coverMedia?.url)) return true
    const gallery = Array.isArray(album?.gallery) ? album.gallery : []
    for (const ph of gallery) {
      if (!ph || typeof ph !== 'object') continue
      if (isLocalUrl(ph.src)) return true
      if (ph.media?.provider === 'local' || isLocalUrl(ph.media?.url)) return true
    }
    return false
  }

  async function getAllAlbums({ includeSeeds = false, syncCloud = false } = {}) {
    await ensureSchemaV3()
    const saved = await idbGetAll(STORES.albums)
    const deleted = new Set(await getDeletedSeedIds())
    const savedMap = new Map(saved.map((item) => [item.id, item]))
    const seeds = seedData.albums || []
    const seedIds = new Set(seeds.map((s) => s.id))
    const defaultOwner = seedData.members?.[0]?.id || 'member-a'

    if (syncCloud && useCloudAuth && activeUid && typeof firebase.listAlbumsForUser === 'function') {
      const syncWarnings = []
      const cloudIds = new Set()
      let pullOk = false
      try {
        const cloudRaw = await firebase.listAlbumsForUser(activeUid)
        if (Array.isArray(cloudRaw)) {
          pullOk = true
          knownCloudAlbumIds.clear()
          for (const raw of cloudRaw) {
            const normalized = normalizeCloudAlbumRecord(raw)
            if (!normalized?.id || seedIds.has(normalized.id)) continue
            cloudIds.add(normalized.id)
            knownCloudAlbumIds.add(normalized.id)
            const localRec = savedMap.get(normalized.id)
            const localUpdated = toTimestampMs(localRec?.updatedAt, 0)
            const cloudUpdated = toTimestampMs(normalized.updatedAt, 0)
            if (!localRec || cloudUpdated >= localUpdated) {
              const merged = {
                ...(localRec || {}),
                ...normalized,
                status: normalized.status || localRec?.status || 'active',
              }
              savedMap.set(merged.id, merged)
              await idbPut(STORES.albums, merged).catch(() => {})
            }
          }
        }
      } catch (err) {
        const detail = extractReadableSyncError(err, 'Lỗi kết nối Firestore.')
        syncWarnings.push(`Chưa đồng bộ được album từ Cloud (${detail}). Đang hiển thị bản lưu trên máy.`)
      }

      if (pullOk && typeof firebase.saveAlbumToCloud === 'function') {
        let localOnlyMediaCount = 0
        const pushFailedTitles = []
        let pushFailedDetail = ''
        for (const rec of [...savedMap.values()]) {
          if (!rec?.id || seedIds.has(rec.id) || rec.status === 'trash') continue
          const ownerId = String(rec.ownerId || '')
          const isOwnedByActive =
            !ownerId || ownerId === activeUid || ownerId.startsWith('member-')
          if (!isOwnedByActive) continue
          const existsOnCloud = cloudIds.has(rec.id)
          const needsPush = rec.cloudSynced !== true || !existsOnCloud
          if (!needsPush) continue
          if (hasUnsyncedLocalMedia(rec)) {
            localOnlyMediaCount += 1
            continue
          }
          try {
            await firebase.saveAlbumToCloud(
              { ...rec, ownerId: activeUid },
              { knownExists: existsOnCloud },
            )
            knownCloudAlbumIds.add(rec.id)
            const synced = { ...rec, ownerId: activeUid, cloudSynced: true }
            savedMap.set(synced.id, synced)
            await idbPut(STORES.albums, synced).catch(() => {})
          } catch (err) {
            const detail = extractReadableSyncError(err, 'Không đẩy được album lên Cloud.')
            if (!pushFailedDetail) pushFailedDetail = detail
            pushFailedTitles.push(rec.title || rec.id)
          }
        }
        if (pushFailedTitles.length > 0) {
          const sampleNames = pushFailedTitles.slice(0, 2).join(', ')
          const suffix = pushFailedTitles.length > 2 ? ` (+${pushFailedTitles.length - 2})` : ''
          syncWarnings.push(
            `Chưa đồng bộ được album "${sampleNames}"${suffix} lên Cloud (${pushFailedDetail}).`,
          )
        }
        if (localOnlyMediaCount > 0) {
          syncWarnings.push(
            `Có ${localOnlyMediaCount} album chứa ảnh lưu tạm trên thiết bị này. Hãy mở album và tải lại ảnh để xem được trên thiết bị khác.`,
          )
        }
      }

      lastSyncWarning = syncWarnings[0] || ''
    }

    const mergedSeeds = includeSeeds
      ? seeds
          .filter((s) => !deleted.has(s.id))
          .map((s) => {
            const override = savedMap.get(s.id)
            if (!override) return structuredClone(s)
            savedMap.delete(s.id)
            const category = override.category || s.category
            const isSolo = category === 'solo'
            return {
              ...structuredClone(s),
              ...override,
              category,
              ownerId: override.ownerId || s.ownerId,
              shareMode: isSolo ? 'private' : override.shareMode || s.shareMode || 'linked',
              allowedMembers: isSolo
                ? []
                : Array.isArray(override.allowedMembers)
                  ? override.allowedMembers
                  : s.allowedMembers || [],
              allowPhotoReuse: isSolo
                ? false
                : typeof override.allowPhotoReuse === 'boolean'
                  ? override.allowPhotoReuse
                  : s.allowPhotoReuse !== false,
              isSeed: true,
            }
          })
      : []

    if (!includeSeeds) {
      for (const sid of seedIds) {
        savedMap.delete(sid)
      }
    }

    const customAlbums = [...savedMap.values()]
      .filter((a) => a && a.status !== 'trash')
      .map((a) => {
        const isSolo = a.category === 'solo'
        return {
          ...a,
          ownerId: a.ownerId || defaultOwner,
          shareMode: isSolo ? 'private' : a.shareMode || 'linked',
          allowedMembers: isSolo ? [] : Array.isArray(a.allowedMembers) ? a.allowedMembers : [],
          allowPhotoReuse: isSolo ? false : a.allowPhotoReuse !== false,
        }
      })
      .sort((a, b) => toTimestampMs(b.createdAt, 0) - toTimestampMs(a.createdAt, 0))

    return [...customAlbums, ...mergedSeeds]
  }

  async function saveAlbum(album) {
    const isSolo = album.category === 'solo'
    const defaultOwner = seedData.members?.[0]?.id || 'member-a'
    const sanitizePersistedSrc = (raw) => {
      const s = String(raw || '').trim()
      return s.startsWith('blob:') ? '' : s
    }
    const cleanGallery = (Array.isArray(album.gallery) ? album.gallery : []).map((ph) => {
      if (!ph || typeof ph !== 'object') return ph
      const permanentSrc = sanitizePersistedSrc(ph.remoteSrc) || sanitizePersistedSrc(ph.src)
      const mediaUrl =
        ph.media?.url && !String(ph.media.url).startsWith('blob:') ? String(ph.media.url).trim() : ''
      const rawType = String(ph.type || '').trim().toLowerCase()
      const resolvedType = ['image', 'video', 'embed'].includes(rawType)
        ? rawType
        : ph.media?.resourceType === 'video'
          ? 'video'
          : ''
      const permanentPoster = sanitizePersistedSrc(ph.posterRemote) || sanitizePersistedSrc(ph.poster)
      const next = {
        src: permanentSrc || mediaUrl || '',
        caption: ph.caption || '',
        alt: ph.alt || ph.caption || '',
        credit: ph.credit || '',
        media: ph.media && typeof ph.media === 'object' ? ph.media : null,
        ...(resolvedType ? { type: resolvedType } : {}),
        ...(permanentPoster ? { poster: permanentPoster } : {}),
      }
      return next
    })
    const firstVisualCover = (() => {
      const first = cleanGallery[0]
      if (!first) return ''
      if (first.type === 'embed' || first.type === 'video') {
        return sanitizePersistedSrc(first.poster) || (first.type === 'video' ? '' : first.src) || ''
      }
      return first.src || ''
    })()
    const permanentCover =
      sanitizePersistedSrc(album.coverMedia?.url) ||
      sanitizePersistedSrc(album.cover) ||
      firstVisualCover ||
      ''
    const rawAudio = album.audioMedia && typeof album.audioMedia === 'object' ? album.audioMedia : null
    const rawAudioUrl = sanitizePersistedSrc(rawAudio?.url)
    const isSafeAudioUrl = /^(https:\/\/|\.\/|preset:\/\/[a-z0-9-]+$)/i.test(rawAudioUrl)
    const rawUnlockAt = album.unlockAt ?? rawAudio?.unlockAt ?? ''
    const parsedUnlockMs =
      typeof rawUnlockAt === 'number'
        ? rawUnlockAt
        : rawUnlockAt
          ? Date.parse(String(rawUnlockAt).trim())
          : NaN
    const cleanUnlockAt = Number.isFinite(parsedUnlockMs) && parsedUnlockMs > 0
      ? new Date(parsedUnlockMs).toISOString()
      : ''
    const cleanUnlockHint = cleanUnlockAt
      ? String(album.unlockHint ?? rawAudio?.unlockHint ?? '').trim().slice(0, 140)
      : ''
    const decodedStyle = decodeLocalStyleCfg(rawAudio?.styleCfg || '')
    const cleanStyle = normalizeLocalStyleObj({
      mood: album.mood ?? decodedStyle.mood,
      textSize: album.textSize ?? decodedStyle.textSize,
      fontStyle: album.fontStyle ?? decodedStyle.fontStyle,
      bgOverlay: album.bgOverlay ?? decodedStyle.bgOverlay,
      bgBlur: album.bgBlur ?? decodedStyle.bgBlur,
    })
    const styleCfg = encodeLocalStyleCfg(cleanStyle)
    const cleanAudioMedia = isSafeAudioUrl
      ? {
          url: rawAudioUrl,
          name: String(rawAudio?.name || 'Nhạc nền').trim().slice(0, 120) || 'Nhạc nền',
          ...(rawAudio?.mimeType ? { mimeType: String(rawAudio.mimeType).trim().slice(0, 80) } : {}),
          ...(Number.isFinite(Number(rawAudio?.sizeBytes)) && Number(rawAudio.sizeBytes) >= 0
            ? { sizeBytes: Math.round(Number(rawAudio.sizeBytes)) }
            : {}),
          ...(cleanUnlockAt ? { unlockAt: cleanUnlockAt } : {}),
          ...(cleanUnlockHint ? { unlockHint: cleanUnlockHint } : {}),
          ...(styleCfg ? { styleCfg } : {}),
        }
      : cleanUnlockAt || styleCfg
        ? {
            url: '',
            name: '',
            ...(cleanUnlockAt ? { unlockAt: cleanUnlockAt } : {}),
            ...(cleanUnlockHint ? { unlockHint: cleanUnlockHint } : {}),
            ...(styleCfg ? { styleCfg } : {}),
          }
        : null
    const rawParticleType = String(album.particleType || '').trim().toLowerCase()
    const cleanParticleType = ['off', 'petals', 'snow', 'leaves', 'dust', 'fireflies'].includes(rawParticleType)
      ? rawParticleType
      : ''
    const clean = {
      ...album,
      cover: permanentCover,
      audioMedia: cleanAudioMedia,
      unlockAt: cleanUnlockAt,
      unlockHint: cleanUnlockHint,
      mood: cleanStyle.mood,
      textSize: cleanStyle.textSize,
      fontStyle: cleanStyle.fontStyle,
      bgOverlay: cleanStyle.bgOverlay,
      bgBlur: cleanStyle.bgBlur,
      particleType: cleanParticleType,
      gallery: cleanGallery,
      ownerId: album.ownerId || (useCloudAuth && activeUid ? activeUid : defaultOwner),
      ownerDisplay: String(album.ownerDisplay || '').trim().slice(0, 80),
      shareMode: isSolo ? 'private' : album.shareMode || 'linked',
      allowedMembers: isSolo ? [] : Array.isArray(album.allowedMembers) ? album.allowedMembers : [],
      allowPhotoReuse: isSolo ? false : album.allowPhotoReuse !== false,
      isPaid: Boolean(album.isPaid === true),
      planName: String(album.planName || ''),
      priceVnd: Math.max(0, Number(album.priceVnd || 0)),
      paidAt: album.paidAt ?? null,
      updatedAt: Date.now(),
      createdAt: toTimestampMs(album.createdAt, Date.now()),
    }
    delete clean.mediaErrors
    let cloudSynced = false
    let cloudError = ''
    if (useCloudAuth && activeUid) {
      try {
        const knownExists = knownCloudAlbumIds.has(clean.id) || album.cloudSynced === true
        const res = await firebase.saveAlbumToCloud(clean, { knownExists })
        if (!res) {
          throw new Error('Máy chủ không xác nhận đã lưu album lên Cloud.')
        }
        knownCloudAlbumIds.add(clean.id)
        cloudSynced = true
        lastSyncWarning = ''
      } catch (err) {
        const detail = extractReadableSyncError(err, 'Không thể ghi album lên Firestore.')
        cloudError = `Đã lưu tạm trên máy này, nhưng chưa đồng bộ được lên Cloud (${detail}).`
        lastSyncWarning = cloudError
      }
    }
    const persisted = { ...clean, cloudSynced }
    await idbPut(STORES.albums, persisted)
    return cloudError ? { ...persisted, cloudError } : persisted
  }

  async function deleteAlbum(id) {
    const existing = (await idbGetAll(STORES.albums)).find((a) => a.id === id) || null
    const isSeed = (seedData.albums || []).some((s) => s.id === id)
    if (
      existing &&
      !isSeed &&
      useCloudAuth &&
      activeUid &&
      typeof firebase.saveAlbumToCloud === 'function' &&
      (knownCloudAlbumIds.has(id) || existing.cloudSynced === true || existing.ownerId === activeUid) &&
      (!existing.ownerId || existing.ownerId === activeUid || String(existing.ownerId).startsWith('member-'))
    ) {
      try {
        await firebase.saveAlbumToCloud(
          {
            ...existing,
            ownerId: activeUid,
            status: 'trash',
            deletedAt: Date.now(),
          },
          { knownExists: true },
        )
      } catch (err) {
        const detail = extractReadableSyncError(err, 'Không thể cập nhật trạng thái xóa trên Cloud.')
        lastSyncWarning = `Đã xóa trên máy này nhưng chưa đồng bộ xóa lên Cloud (${detail}).`
      }
    }
    await idbDelete(STORES.albums, id)
    if (isSeed) {
      const deleted = await getDeletedSeedIds()
      if (!deleted.includes(id)) {
        deleted.push(id)
        await setMeta('deletedSeeds', deleted)
      }
    }
    if (existing) {
      const targets = new Map()
      const addTarget = (item) => {
        if (!item) return
        if (typeof item === 'string') targets.set(item, item)
        else if (item.provider === 'r2') {
          const u = r2.buildUrl(item)
          if (u) targets.set(u, item)
        }
      }
      addTarget(existing.coverMedia || existing.cover)
      for (const ph of Array.isArray(existing.gallery) ? existing.gallery : []) {
        addTarget(ph?.media || ph?.src)
      }
      for (const target of targets.values()) {
        deleteMedia(target).catch(() => {})
      }
    }
    return true
  }

  async function restoreSeedAlbums() {
    await setMeta('deletedSeeds', [])
  }

  async function addPhotosToAlbum(albumId, newPhotos) {
    const all = await getAllAlbums()
    const target = all.find((a) => a.id === albumId)
    if (!target) throw new Error('Không tìm thấy album.')
    const gallery = Array.isArray(target.gallery) ? [...target.gallery] : []
    gallery.push(...newPhotos)
    const updated = { ...target, gallery }
    if (!updated.cover && newPhotos[0]?.src) updated.cover = newPhotos[0].src
    if (!updated.coverMedia && newPhotos[0]?.media) updated.coverMedia = newPhotos[0].media
    return saveAlbum(updated)
  }

  async function removePhotoFromAlbum(albumId, photoIndex) {
    const all = await getAllAlbums()
    const target = all.find((a) => a.id === albumId)
    if (!target) throw new Error('Không tìm thấy album.')
    const gallery = Array.isArray(target.gallery) ? [...target.gallery] : []
    if (photoIndex < 0 || photoIndex >= gallery.length) {
      throw new Error('Không tìm thấy mục cần xóa trong album.')
    }
    const [removed] = gallery.splice(photoIndex, 1)
    let cover = target.cover
    let coverMedia = target.coverMedia
    if (removed && (cover === removed.src || cover === removed.poster)) {
      const nextFirst = gallery[0]
      cover = nextFirst
        ? (nextFirst.type === 'video' || nextFirst.type === 'embed'
            ? nextFirst.poster || ''
            : nextFirst.src || '')
        : ''
      coverMedia = nextFirst?.media || null
    }
    const saved = await saveAlbum({ ...target, gallery, cover, coverMedia })
    if (removed?.media || removed?.src) {
      deleteMedia(removed.media || removed.src).catch(() => {})
    }
    if (removed?.poster && removed.poster !== removed.src) {
      deleteMedia(removed.poster).catch(() => {})
    }
    return saved
  }

  async function getDeletedGuestbookIds() {
    const rec = await getMeta('deletedGuestbookIds', [])
    return Array.isArray(rec) ? rec : []
  }

  async function getGuestbook({ syncCloud = false } = {}) {
    const saved = await idbGetAll(STORES.guestbook)
    const seedIds = new Set((seedData.guestbook || []).map((item) => item.id))
    const hiddenLocalIds = new Set(await getDeletedGuestbookIds())
    const byId = new Map()
    for (const item of saved) {
      if (!item?.id || seedIds.has(item.id) || item.isSample || hiddenLocalIds.has(item.id)) continue
      byId.set(item.id, item)
    }

    if (
      syncCloud &&
      useCloudAuth &&
      activeUid &&
      typeof firebase.listGuestbookForUser === 'function'
    ) {
      const cloudIds = new Set()
      let pullOk = false
      try {
        const cloudNotes = await firebase.listGuestbookForUser(activeUid)
        if (Array.isArray(cloudNotes)) {
          pullOk = true
          for (const raw of cloudNotes) {
            if (!raw?.id || seedIds.has(raw.id) || hiddenLocalIds.has(raw.id)) continue
            cloudIds.add(raw.id)
            const normalized = {
              id: raw.id,
              ownerId: raw.ownerId || activeUid,
              sender: String(raw.sender || 'Ẩn danh'),
              relation: String(raw.relation || 'Gia đình'),
              message: String(raw.message || ''),
              stamp: Number(raw.stamp || 0),
              dateLabel: String(raw.dateLabel || ''),
              createdAt: toTimestampMs(raw.createdAt, Date.now()),
              cloudSynced: true,
            }
            byId.set(normalized.id, normalized)
            await idbPut(STORES.guestbook, normalized).catch(() => {})
          }
        }
      } catch (err) {
        const detail = extractReadableSyncError(err, 'Không tải được sổ lưu bút từ Cloud.')
        if (!lastSyncWarning) {
          lastSyncWarning = `Chưa đồng bộ được sổ lưu bút từ Cloud (${detail}).`
        }
      }

      if (pullOk && typeof firebase.saveGuestbookNoteToCloud === 'function') {
        for (const localNote of [...byId.values()]) {
          if (!localNote?.id || !String(localNote.message || '').trim()) continue
          if (localNote.ownerId && localNote.ownerId !== activeUid) continue
          const needsPush = localNote.cloudSynced !== true || !cloudIds.has(localNote.id)
          if (!needsPush) continue
          try {
            const res = await firebase.saveGuestbookNoteToCloud({ ...localNote, ownerId: activeUid })
            if (res) {
              const synced = { ...localNote, ownerId: activeUid, cloudSynced: true }
              byId.set(synced.id, synced)
              await idbPut(STORES.guestbook, synced).catch(() => {})
            }
          } catch (err) {
            const detail = extractReadableSyncError(err, 'Không đẩy được lời nhắn cũ lên Cloud.')
            if (!lastSyncWarning) {
              lastSyncWarning = `Chưa đồng bộ được một số lời nhắn lên Cloud (${detail}).`
            }
            break
          }
        }
      }
    }

    return [...byId.values()].sort(
      (a, b) => toTimestampMs(b.createdAt, 0) - toTimestampMs(a.createdAt, 0),
    )
  }

  async function addNote(note) {
    const entry = {
      id: generateSecureId('note', 22),
      ownerId: useCloudAuth && activeUid ? activeUid : undefined,
      sender: String(note.sender || 'Ẩn danh').trim().slice(0, 70),
      relation: String(note.relation || 'Gia đình').trim().slice(0, 50),
      message: String(note.message || '').trim().slice(0, 850),
      stamp: Number(note.stamp || 0),
      dateLabel: formatVietnameseDate(new Date()),
      createdAt: Date.now(),
    }
    let cloudSynced = false
    let cloudError = ''
    if (useCloudAuth && activeUid && typeof firebase.saveGuestbookNoteToCloud === 'function') {
      try {
        const res = await firebase.saveGuestbookNoteToCloud(entry)
        if (!res) {
          throw new Error('Máy chủ không xác nhận đã lưu lời nhắn lên Cloud.')
        }
        cloudSynced = true
      } catch (err) {
        const detail = extractReadableSyncError(err, 'Không thể lưu lời nhắn lên Cloud.')
        cloudError = `Đã lưu tạm trên máy này, chưa đồng bộ được lên Cloud (${detail}).`
        lastSyncWarning = cloudError
      }
    }
    const persisted = { ...entry, cloudSynced }
    await idbPut(STORES.guestbook, persisted)
    return cloudError ? { ...persisted, cloudError } : persisted
  }

  async function deleteNote(id) {
    if (id) {
      const hidden = await getDeletedGuestbookIds()
      if (!hidden.includes(id)) {
        hidden.push(id)
        await setMeta('deletedGuestbookIds', hidden)
      }
    }
    return idbDelete(STORES.guestbook, id)
  }

  async function getThemesMap() {
    const saved = await getMeta('themesByMember', null)
    return saved && typeof saved === 'object' ? saved : {}
  }

  async function setMemberTheme(memberId, themeId) {
    const map = await getThemesMap()
    map[memberId] = String(themeId || 'poster')
    await setMeta('themesByMember', map)
    return map
  }

  async function getMemberPrefsMap({ syncCloud = false, memberId = '' } = {}) {
    const saved = await getMeta('memberPrefs', null)
    const map = saved && typeof saved === 'object' ? saved : {}
    if (
      syncCloud &&
      useCloudAuth &&
      activeUid &&
      typeof firebase.loadMemberPrefsFromCloud === 'function'
    ) {
      try {
        const remote = await firebase.loadMemberPrefsFromCloud(activeUid)
        if (remote?.prefs && typeof remote.prefs === 'object') {
          const targetKey = memberId || activeUid
          const prev = map[targetKey] && typeof map[targetKey] === 'object' ? map[targetKey] : {}
          const merged = { ...prev, ...remote.prefs }
          if (remote.prefs.featuredAlbumByCategory && typeof remote.prefs.featuredAlbumByCategory === 'object') {
            merged.featuredAlbumByCategory = { ...remote.prefs.featuredAlbumByCategory }
          }
          map[targetKey] = merged
          await setMeta('memberPrefs', map)
        }
      } catch (err) {
        const detail = extractReadableSyncError(err, 'Không thể tải thiết lập ghim từ Cloud.')
        lastSyncWarning = detail
      }
    }
    return map
  }

  async function setMemberPrefs(memberId, patch) {
    const map = await getMemberPrefsMap()
    const current = map[memberId] && typeof map[memberId] === 'object' ? map[memberId] : {}
    map[memberId] = { ...current, ...patch }
    await setMeta('memberPrefs', map)
    if (
      useCloudAuth &&
      activeUid &&
      patch &&
      typeof patch === 'object' &&
      typeof firebase.saveMemberPrefsToCloud === 'function'
    ) {
      try {
        await firebase.saveMemberPrefsToCloud(patch)
        lastSyncWarning = ''
      } catch (err) {
        const detail = extractReadableSyncError(err, 'Không thể đồng bộ thiết lập lên Cloud.')
        lastSyncWarning = `Đã lưu tạm trên máy này, chưa đồng bộ thiết lập lên Cloud (${detail}).`
      }
    }
    return map
  }

  async function getMemberAudio(memberId) {
    return getMeta('audio_' + memberId, null)
  }

  async function setMemberAudio(memberId, audioRec) {
    await setMeta('audio_' + memberId, audioRec)
    return audioRec
  }

  async function clearMemberAudio(memberId) {
    return idbDelete(STORES.meta, 'audio_' + memberId)
  }

  async function getMemberBg(memberId) {
    return getMeta('bg_' + memberId, null)
  }

  async function setMemberBg(memberId, dataUrl) {
    await setMeta('bg_' + memberId, dataUrl)
    return dataUrl
  }

  async function clearMemberBg(memberId) {
    return idbDelete(STORES.meta, 'bg_' + memberId)
  }

  async function exportBackup() {
    const albums = await idbGetAll(STORES.albums)
    const guestbook = await idbGetAll(STORES.guestbook)
    const deletedSeeds = await getDeletedSeedIds()
    const members = await getMembers()
    const links = await getLinks()
    const hiddenByMember = await getHiddenMap()
    const themesByMember = await getThemesMap()
    const memberPrefs = await getMemberPrefsMap()
    return JSON.stringify(
      {
        version: 4,
        exportedAt: new Date().toISOString(),
        albums,
        guestbook,
        deletedSeeds,
        members,
        links,
        hiddenByMember,
        themesByMember,
        memberPrefs,
      },
      null,
      2,
    )
  }

  async function importBackup(jsonText) {
    const data = JSON.parse(jsonText)
    if (!data || typeof data !== 'object') {
      throw new Error('Tệp sao lưu không hợp lệ.')
    }
    if (Array.isArray(data.albums)) {
      for (const album of data.albums) {
        if (album?.id && album?.title) {
          const isSolo = album.category === 'solo'
          await idbPut(STORES.albums, {
            ...album,
            shareMode: isSolo ? 'private' : album.shareMode || 'linked',
            allowedMembers: isSolo
              ? []
              : Array.isArray(album.allowedMembers)
                ? album.allowedMembers
                : [],
            allowPhotoReuse: isSolo ? false : album.allowPhotoReuse !== false,
          })
        }
      }
    }
    if (Array.isArray(data.guestbook)) {
      for (const note of data.guestbook) {
        if (note?.id && note?.message) await idbPut(STORES.guestbook, note)
      }
    }
    if (Array.isArray(data.deletedSeeds)) await setMeta('deletedSeeds', data.deletedSeeds)
    if (Array.isArray(data.members) && data.members.length) await saveMembers(data.members)
    if (Array.isArray(data.links)) {
      const scopes = getSharedScopes()
      const validLinks = data.links.filter((l) => l && scopes.includes(l.scope))
      await saveLinks(validLinks)
    }
    if (data.hiddenByMember && typeof data.hiddenByMember === 'object') {
      await setMeta('hiddenByMember', data.hiddenByMember)
    }
    if (data.themesByMember && typeof data.themesByMember === 'object') {
      await setMeta('themesByMember', data.themesByMember)
    }
    if (data.memberPrefs && typeof data.memberPrefs === 'object') {
      await setMeta('memberPrefs', data.memberPrefs)
    }
    await setMeta('schemaVersion', SCHEMA_VERSION)
    return true
  }

  function compressImage(file, maxWidth = 1440, quality = 0.84) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        reject(new Error('Vui lòng chọn tệp hình ảnh hợp lệ.'))
        return
      }
      const reader = new FileReader()
      reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh.'))
      reader.onload = () => {
        const image = new Image()
        image.onerror = () => reject(new Error('Ảnh bị lỗi hoặc không được hỗ trợ.'))
        image.onload = () => {
          const scale = image.width > maxWidth ? maxWidth / image.width : 1
          const width = Math.max(1, Math.round(image.width * scale))
          const height = Math.max(1, Math.round(image.height * scale))
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          const ctx = canvas.getContext('2d')
          ctx.drawImage(image, 0, 0, width, height)
          const dataUrl = canvas.toDataURL('image/jpeg', quality)
          resolve({ src: dataUrl, width, height })
        }
        image.src = reader.result
      }
      reader.readAsDataURL(file)
    })
  }

  function slugify(text) {
    return (
      String(text || 'ky-niem')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'ky-niem'
    )
  }

  function formatVietnameseDate(input) {
    const d = input instanceof Date ? input : new Date(input)
    if (Number.isNaN(d.getTime())) return String(input || '')
    const dd = String(d.getDate()).padStart(2, '0')
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const yyyy = d.getFullYear()
    return `${dd}/${mm}/${yyyy}`
  }

  // ==========================================================
  // 4. SITE CONFIG CÔNG KHAI & CHIA SẺ TRANG / MỞ KHÓA THANH TOÁN
  // ==========================================================

  const LOCAL_SITE_CONFIG_KEY = 'siteConfigPublic_v1'

  async function getPublicSiteConfig() {
    try {
      const remote = await firebase.getSitePublicConfig()
      if (remote && typeof remote === 'object') {
        await setMeta(LOCAL_SITE_CONFIG_KEY, remote).catch(() => {})
        return remote
      }
    } catch {
      // Fallback sang localProvider nếu offline hoặc chưa cấu hình
    }
    const localCfg = await getMeta(LOCAL_SITE_CONFIG_KEY, null)
    return localCfg && typeof localCfg === 'object' ? localCfg : null
  }

  async function savePublicSiteConfig(cfg = {}) {
    if (useCloudAuth && activeUid) {
      await firebase.saveSitePublicConfig(cfg)
    }
    const saved = { ...cfg, updatedAt: Date.now() }
    await setMeta(LOCAL_SITE_CONFIG_KEY, saved)
    return saved
  }

  const siteConfigApi = {
    getPublicConfig: getPublicSiteConfig,
    savePublicConfig: savePublicSiteConfig,
  }

  function normalizePublicAlbumMedia(album) {
    if (!album || typeof album !== 'object') return null
    const rawGallery = Array.isArray(album.gallery) ? album.gallery : []
    const gallery = rawGallery.map((ph) => {
      if (!ph || typeof ph !== 'object') return ph
      const mediaUrl = typeof ph.media?.url === 'string' ? ph.media.url.trim() : ''
      const rawSrc = typeof ph.src === 'string' ? ph.src.trim() : ''
      const resolvedSrc = rawSrc || mediaUrl
      const rawType = String(ph.type || '').trim().toLowerCase()
      const resolvedType = ['image', 'video', 'embed'].includes(rawType)
        ? rawType
        : ph.media?.resourceType === 'video'
          ? 'video'
          : ''
      const rawPoster = typeof ph.poster === 'string' ? ph.poster.trim() : ''
      return {
        ...ph,
        src: resolvedSrc,
        ...(resolvedType ? { type: resolvedType } : {}),
        ...(rawPoster ? { poster: rawPoster } : {}),
      }
    })
    const coverMediaUrl =
      typeof album.coverMedia?.url === 'string' ? album.coverMedia.url.trim() : ''
    const firstGalleryCover = (() => {
      for (const ph of gallery) {
        if (!ph) continue
        if (ph.type === 'video' || ph.type === 'embed') {
          if (ph.poster) return ph.poster
          continue
        }
        if (ph.src) return ph.src
      }
      return ''
    })()
    const cover =
      (typeof album.cover === 'string' && album.cover.trim()) ||
      coverMediaUrl ||
      firstGalleryCover ||
      ''
    const rawAudioUrl =
      album.audioMedia && typeof album.audioMedia.url === 'string'
        ? album.audioMedia.url.trim()
        : ''
    const rawUnlockAt = album.unlockAt ?? album.audioMedia?.unlockAt ?? ''
    const parsedUnlockMs =
      typeof rawUnlockAt === 'number'
        ? rawUnlockAt
        : rawUnlockAt
          ? Date.parse(String(rawUnlockAt).trim())
          : NaN
    const unlockAt = Number.isFinite(parsedUnlockMs) && parsedUnlockMs > 0
      ? new Date(parsedUnlockMs).toISOString()
      : ''
    const unlockHint = unlockAt
      ? String(album.unlockHint ?? album.audioMedia?.unlockHint ?? '').trim().slice(0, 140)
      : ''
    const decodedStyle = decodeLocalStyleCfg(album.audioMedia?.styleCfg || '')
    const styleObj = normalizeLocalStyleObj({
      mood: album.mood ?? decodedStyle.mood,
      textSize: album.textSize ?? decodedStyle.textSize,
      fontStyle: album.fontStyle ?? decodedStyle.fontStyle,
      bgOverlay: album.bgOverlay ?? decodedStyle.bgOverlay,
      bgBlur: album.bgBlur ?? decodedStyle.bgBlur,
    })
    const styleCfg = encodeLocalStyleCfg(styleObj)
    const audioMedia =
      rawAudioUrl && /^(https:\/\/|\.\/|preset:\/\/[a-z0-9-]+$)/i.test(rawAudioUrl)
        ? {
            url: rawAudioUrl,
            name: String(album.audioMedia?.name || 'Nhạc nền').trim().slice(0, 120) || 'Nhạc nền',
            ...(album.audioMedia?.mimeType
              ? { mimeType: String(album.audioMedia.mimeType).trim().slice(0, 80) }
              : {}),
            ...(unlockAt ? { unlockAt } : {}),
            ...(unlockHint ? { unlockHint } : {}),
            ...(styleCfg ? { styleCfg } : {}),
          }
        : unlockAt || styleCfg
          ? {
              url: '',
              name: '',
              ...(unlockAt ? { unlockAt } : {}),
              ...(unlockHint ? { unlockHint } : {}),
              ...(styleCfg ? { styleCfg } : {}),
            }
          : null
    const rawParticle = String(album.particleType || '').trim().toLowerCase()
    const particleType = ['off', 'petals', 'snow', 'leaves', 'dust', 'fireflies'].includes(rawParticle)
      ? rawParticle
      : ''
    const hasEncryptedMedia = Boolean(
      album.coverMedia?.isEncrypted === true ||
        gallery.some((ph) => ph?.media?.isEncrypted === true),
    )
    return {
      ...album,
      cover,
      audioMedia,
      unlockAt,
      unlockHint,
      mood: styleObj.mood,
      textSize: styleObj.textSize,
      fontStyle: styleObj.fontStyle,
      bgOverlay: styleObj.bgOverlay,
      bgBlur: styleObj.bgBlur,
      particleType,
      gallery,
      hasEncryptedMedia,
    }
  }

  async function getPublicAlbum(albumId) {
    const id = String(albumId || '').trim()
    if (!id) return null
    try {
      const remote = await firebase.getPublicAlbumById(id)
      if (remote) {
        return normalizePublicAlbumMedia(remote)
      }
    } catch {
      // Fallback local khi kiểm thử ngoại tuyến
    }
    const localAlbums = await getAllAlbums()
    const found = localAlbums.find((a) => a.id === id) || null
    return found ? normalizePublicAlbumMedia(found) : null
  }

  async function listAllPagesPage({ limitCount = 200, cursor = null } = {}) {
    if (useCloudAuth && activeUid) {
      if (typeof firebase.listAlbumsForAdminPage === 'function') {
        const res = await firebase.listAlbumsForAdminPage({ limitCount, cursor })
        if (res && Array.isArray(res.items)) return res
      }
      const cloudList = await firebase.listAlbumsForAdmin()
      return { items: Array.isArray(cloudList) ? cloudList : [], nextCursor: null, hasMore: false }
    }
    const all = await getAllAlbums()
    return { items: all.filter((a) => a.category !== 'solo'), nextCursor: null, hasMore: false }
  }

  async function listAllPages() {
    const res = await listAllPagesPage({ limitCount: 200, cursor: null })
    return res.items
  }

  async function setPagePaidStatus(albumId, { isPaid, planName, priceVnd } = {}) {
    const id = String(albumId || '').trim()
    if (!id) throw new Error('Thiếu mã trang kỷ niệm.')
    const paid = Boolean(isPaid)
    const patch = { isPaid: paid }
    if (planName !== undefined) patch.planName = String(planName || '')
    if (priceVnd !== undefined) patch.priceVnd = Math.max(0, Number(priceVnd || 0))
    if (useCloudAuth && activeUid) {
      await firebase.setAlbumPaidStatus(id, patch)
    }
    const all = await getAllAlbums()
    const target = all.find((a) => a.id === id)
    if (target) {
      const updated = {
        ...target,
        isPaid: paid,
        paidAt: paid ? Date.now() : null,
        ...(planName !== undefined ? { planName: String(planName || '') } : {}),
        ...(priceVnd !== undefined ? { priceVnd: Math.max(0, Number(priceVnd || 0)) } : {}),
        updatedAt: Date.now(),
      }
      await idbPut(STORES.albums, updated)
      return updated
    }
    return { id, isPaid: paid, planName, priceVnd, paidAt: paid ? Date.now() : null }
  }

  const publicPagesApi = {
    getPublicAlbum,
    listAllPages,
    listAllPagesPage,
    setPagePaidStatus,
  }

  return {
    // Multi-provider adapter API
    uploadMedia,
    deleteMedia,
    getMediaUrl,
    hydrateAlbumMedia,
    hydrateAlbumsMedia,
    getLastSyncWarning,
    clearLastSyncWarning,
    saveRecord,
    loadRecord,
    setCloudSession,
    setAccountNamespace,
    configureSeeds,
    auth: authApi,
    admin: adminApi,
    privateRooms: privateRoomsApi,
    recovery: recoveryApi,
    siteConfig: siteConfigApi,
    publicPages: publicPagesApi,
    getMeta,
    setMeta,
    getGlobalMeta,
    setGlobalMeta,
    // Existing domain API (100% UI compatibility)
    getMembers,
    saveMembers,
    addMember,
    getActiveMemberId,
    setActiveMemberId,
    getLinks,
    saveLinks,
    areLinked,
    getLinkBetween,
    requestLink,
    acceptLink,
    removeLink,
    getHiddenMap,
    setAlbumHiddenForMember,
    getThemesMap,
    setMemberTheme,
    getMemberPrefsMap,
    setMemberPrefs,
    getMemberAudio,
    setMemberAudio,
    clearMemberAudio,
    getMemberBg,
    setMemberBg,
    clearMemberBg,
    canMemberAccessAlbum,
    isAlbumHiddenForMember,
    getAllAlbums,
    getSampleAlbums,
    getSampleGuestbook,
    saveAlbum,
    deleteAlbum,
    restoreSeedAlbums,
    addPhotosToAlbum,
    removePhotoFromAlbum,
    getGuestbook,
    addNote,
    deleteNote,
    exportBackup,
    importBackup,
    compressImage,
    slugify,
    formatVietnameseDate,
  }
}

export const defaultStorage = createStorageAdapter()
export const { uploadMedia, deleteMedia, getMediaUrl, saveRecord, loadRecord } = defaultStorage
