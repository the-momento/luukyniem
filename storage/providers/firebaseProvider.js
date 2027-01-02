// Provider xác thực & cơ sở dữ liệu Firebase (Auth + Firestore).
// Toàn bộ thao tác Firestore đi qua handleFirestoreError và tuân thủ firestore.rules.

import { getFirebaseClient, handleFirestoreError, OperationType } from '../../config/firebase.js'
import { SECURITY_CONFIG } from '../../config/security.js'
import { generateSecureId } from '../../core/crypto.js'
import { getTodayKey } from '../../core/guard.js'

const EMAIL_DOMAIN_INTERNAL = 'taikhoan.sokyniem.local'
const PENDING_GOOGLE_AUTH_KEY = 'lkn_pending_google_auth_v1'
const PENDING_GOOGLE_AUTH_TTL_MS = 10 * 60 * 1000
const FS_USAGE_STORAGE_KEY = 'lkn_fs_usage_v1'
const POPUP_REDIRECT_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
])

export function getDailyFirestoreUsage(now = new Date(), storage = globalThis.localStorage) {
  const date = getTodayKey(now)
  const fallback = { date, reads: 0, writes: 0 }
  if (!storage || typeof storage.getItem !== 'function') return fallback
  try {
    const raw = storage.getItem(FS_USAGE_STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw)
    if (!parsed || parsed.date !== date) return fallback
    return {
      date,
      reads: Math.max(0, Math.round(Number(parsed.reads || 0))),
      writes: Math.max(0, Math.round(Number(parsed.writes || 0))),
    }
  } catch {
    return fallback
  }
}

export function trackDailyFirestoreUsage({ reads = 0, writes = 0 } = {}, now = new Date(), storage = globalThis.localStorage) {
  const r = Math.max(0, Math.round(Number(reads || 0)))
  const w = Math.max(0, Math.round(Number(writes || 0)))
  if (!r && !w) return getDailyFirestoreUsage(now, storage)
  if (!storage || typeof storage.setItem !== 'function') {
    return { date: getTodayKey(now), reads: r, writes: w }
  }
  const current = getDailyFirestoreUsage(now, storage)
  const next = {
    date: current.date,
    reads: current.reads + r,
    writes: current.writes + w,
  }
  try {
    storage.setItem(FS_USAGE_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // ignore storage quota errors
  }
  return next
}

export function isTopLevelWindow(win = globalThis.window) {
  if (!win) return false
  try {
    return win.self === win.top
  } catch {
    // Cross-origin iframe throws SecurityError when accessing window.top
    return false
  }
}

export function shouldFallbackToRedirect(err, win = globalThis.window) {
  if (!isTopLevelWindow(win)) return false
  const code = String(err?.code || '')
  return POPUP_REDIRECT_FALLBACK_CODES.has(code)
}

export function savePendingGoogleAuth(meta = {}, sessionStore = globalThis.sessionStorage) {
  if (!sessionStore || typeof sessionStore.setItem !== 'function') return false
  try {
    const returnHash = typeof meta.returnHash === 'string' && meta.returnHash.startsWith('#')
      ? meta.returnHash.slice(0, 200)
      : ''
    sessionStore.setItem(
      PENDING_GOOGLE_AUTH_KEY,
      JSON.stringify({
        action: meta.action === 'link' ? 'link' : 'login',
        termsAcceptedAt: String(meta.termsAcceptedAt || '').slice(0, 40),
        termsVersion: String(meta.termsVersion || '').slice(0, 32),
        username: String(meta.username || '').slice(0, 40),
        displayName: String(meta.displayName || '').slice(0, 60),
        returnHash,
        createdAt: Date.now(),
      }),
    )
    return true
  } catch {
    return false
  }
}

export function consumePendingGoogleAuth(sessionStore = globalThis.sessionStorage, now = Date.now()) {
  if (!sessionStore || typeof sessionStore.getItem !== 'function') return null
  try {
    const raw = sessionStore.getItem(PENDING_GOOGLE_AUTH_KEY)
    sessionStore.removeItem?.(PENDING_GOOGLE_AUTH_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const createdAt = Number(parsed.createdAt || 0)
    if (!Number.isFinite(createdAt) || now - createdAt > PENDING_GOOGLE_AUTH_TTL_MS) return null
    return {
      action: parsed.action === 'link' ? 'link' : 'login',
      termsAcceptedAt: typeof parsed.termsAcceptedAt === 'string' ? parsed.termsAcceptedAt : '',
      termsVersion: typeof parsed.termsVersion === 'string' ? parsed.termsVersion : '',
      username: typeof parsed.username === 'string' ? parsed.username : '',
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : '',
      returnHash:
        typeof parsed.returnHash === 'string' && parsed.returnHash.startsWith('#')
          ? parsed.returnHash
          : '',
      createdAt,
    }
  } catch {
    return null
  }
}

export async function executeGoogleSignInHybrid({
  auth,
  authMod,
  googleProvider,
  mode = 'login',
  currentUser = null,
  pendingMeta = {},
  win = globalThis.window,
  sessionStore = globalThis.sessionStorage,
}) {
  const isLink = mode === 'link'
  if (isLink && !currentUser) {
    throw new Error('Bạn cần đăng nhập trước khi liên kết Gmail.')
  }
  try {
    const cred = isLink
      ? await authMod.linkWithPopup(currentUser, googleProvider)
      : await authMod.signInWithPopup(auth, googleProvider)
    return { user: cred.user, redirected: false }
  } catch (err) {
    const redirectFn = isLink ? authMod.linkWithRedirect : authMod.signInWithRedirect
    const canRedirect = shouldFallbackToRedirect(err, win) && typeof redirectFn === 'function'
    if (!canRedirect) {
      throw err
    }
    savePendingGoogleAuth(
      {
        action: isLink ? 'link' : 'login',
        termsAcceptedAt: pendingMeta.termsAcceptedAt || '',
        termsVersion: pendingMeta.termsVersion || '',
        username: pendingMeta.username || '',
        displayName: pendingMeta.displayName || '',
        returnHash: pendingMeta.returnHash || win?.location?.hash || '',
      },
      sessionStore,
    )
    if (isLink) {
      await authMod.linkWithRedirect(currentUser, googleProvider)
    } else {
      await authMod.signInWithRedirect(auth, googleProvider)
    }
    return { user: null, redirected: true }
  }
}

export async function sha256ShortHex(text) {
  const normalized = String(text || '').trim().toLowerCase()
  const data = new TextEncoder().encode(normalized)
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data)
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
  return hex.slice(0, 32)
}

export function normalizeUsername(input) {
  return String(input || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 36)
}

export function ensureValidUsername(input, uid = '') {
  const cleaned = normalizeUsername(input)
  if (cleaned.length >= 2) return cleaned
  const fallback = normalizeUsername(String(uid || '').slice(0, 12)) || 'user'
  const merged = normalizeUsername(`${cleaned}${fallback}`)
  return merged.length >= 2 ? merged.slice(0, 36) : 'user'
}

export function normalizeAllowedUids(rawList, { isSolo = false, maxLen = 50 } = {}) {
  if (isSolo || !Array.isArray(rawList)) return []
  const seen = new Set()
  const out = []
  for (const item of rawList) {
    if (typeof item !== 'string') continue
    const clean = item.trim()
    if (!clean || clean.startsWith('member-') || !/^[a-zA-Z0-9_\-]+$/.test(clean) || clean.length > 128) {
      continue
    }
    if (seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
    if (out.length >= maxLen) break
  }
  return out
}

export function normalizeUserProfileData(uid, profile = {}, { isUpdate = false, existingData = null, emailVerified = false, now = null } = {}) {
  const cleanDisplay = String(profile.displayName || existingData?.displayName || 'Thành viên').trim().slice(0, 60) || 'Thành viên'
  const cleanCode = String(profile.code || cleanDisplay.charAt(0) || 'T')
    .trim()
    .toUpperCase()
    .slice(0, 2) || 'T'
  const cleanUsername = ensureValidUsername(profile.username || existingData?.username || '', uid)
  const accent = /^#[0-9a-fA-F]{6}$/.test(profile.accent || '') ? profile.accent : existingData?.accent || '#ff5b36'
  const linkedGmail = normalizeEmail(profile.linkedGmail || '')
  const gmailVerified = Boolean(emailVerified && profile.gmailVerified)

  const safeAvatarUrl =
    typeof profile.avatarUrl === 'string' && !profile.avatarUrl.startsWith('data:')
      ? profile.avatarUrl.trim().slice(0, 512)
      : undefined
  const safeDefaultPrivacy = ['private', 'linked', 'selected'].includes(profile.defaultPrivacy)
    ? profile.defaultPrivacy
    : undefined

  if (!isUpdate) {
    return {
      uid,
      username: cleanUsername,
      displayName: cleanDisplay,
      code: cleanCode,
      role: String(profile.role || 'Chủ trang').trim().slice(0, 40),
      accent,
      linkedGmail,
      gmailVerified,
      authProvider: ['google', 'password', 'local'].includes(profile.authProvider)
        ? profile.authProvider
        : 'google',
      ...(safeAvatarUrl !== undefined ? { avatarUrl: safeAvatarUrl } : {}),
      ...(safeDefaultPrivacy ? { defaultPrivacy: safeDefaultPrivacy } : {}),
      ...(profile.termsAcceptedAt ? { termsAcceptedAt: String(profile.termsAcceptedAt).slice(0, 40) } : {}),
      ...(profile.termsVersion ? { termsVersion: String(profile.termsVersion).slice(0, 32) } : {}),
      createdAt: now,
      updatedAt: now,
    }
  }

  return {
    displayName: cleanDisplay,
    code: cleanCode,
    role: String(profile.role || existingData?.role || 'Chủ trang').trim().slice(0, 40),
    accent,
    linkedGmail: linkedGmail || existingData?.linkedGmail || '',
    gmailVerified: Boolean(gmailVerified || (existingData?.gmailVerified && emailVerified)),
    authProvider: ['google', 'password', 'local'].includes(profile.authProvider)
      ? profile.authProvider
      : existingData?.authProvider || 'google',
    ...(safeAvatarUrl !== undefined ? { avatarUrl: safeAvatarUrl } : {}),
    ...(safeDefaultPrivacy ? { defaultPrivacy: safeDefaultPrivacy } : {}),
    ...(profile.termsAcceptedAt && !existingData?.termsAcceptedAt
      ? { termsAcceptedAt: String(profile.termsAcceptedAt).slice(0, 40) }
      : {}),
    ...(profile.termsVersion && !existingData?.termsVersion
      ? { termsVersion: String(profile.termsVersion).slice(0, 32) }
      : {}),
    updatedAt: now,
  }
}

export function normalizePrivateAlbumPayload(encryptedEnvelope = {}, { now = null } = {}) {
  const ciphertext = String(encryptedEnvelope.ciphertext || '')
  const iv = String(encryptedEnvelope.iv || '')
  const salt = String(encryptedEnvelope.salt || '').slice(0, 64)
  if (ciphertext.length < 12 || ciphertext.length > 200000) {
    throw new Error('Dữ liệu mã hóa album riêng tư không hợp lệ về độ dài (12–200.000 ký tự).')
  }
  if (iv.length < 8 || iv.length > 64) {
    throw new Error('Vector khởi tạo (IV) của album riêng tư không hợp lệ (8–64 ký tự).')
  }
  const deletedAtNum = Number(encryptedEnvelope.deletedAt)
  return {
    ciphertext,
    iv,
    salt,
    recoveryWrappedKey:
      encryptedEnvelope.recoveryWrappedKey && typeof encryptedEnvelope.recoveryWrappedKey === 'object'
        ? encryptedEnvelope.recoveryWrappedKey
        : {},
    mediaRefs: Array.isArray(encryptedEnvelope.mediaRefs)
      ? encryptedEnvelope.mediaRefs.filter((r) => r && typeof r === 'object').slice(0, 100)
      : [],
    status: encryptedEnvelope.status === 'trash' ? 'trash' : 'active',
    deletedAt:
      encryptedEnvelope.deletedAt !== null &&
      encryptedEnvelope.deletedAt !== undefined &&
      encryptedEnvelope.deletedAt !== '' &&
      Number.isFinite(deletedAtNum)
        ? deletedAtNum
        : null,
    updatedAt: now,
  }
}

export function normalizeMediaKeyPayload(uid, { provider, path, keyBase64, iv, mimeType, allowedUids = [] } = {}, { now = null } = {}) {
  const cleanKey = String(keyBase64 || '').slice(0, 128)
  const cleanIv = String(iv || '').slice(0, 64)
  const cleanPath = String(path || '').slice(0, 512)
  if (cleanKey.length < 16) {
    throw new Error('Khóa mã hóa media không hợp lệ.')
  }
  if (cleanIv.length < 8) {
    throw new Error('IV mã hóa media không hợp lệ.')
  }
  if (!cleanPath) {
    throw new Error('Thiếu đường dẫn tệp media được mã hóa.')
  }
  return {
    ownerId: uid,
    provider: ['r2', 'local'].includes(provider) ? provider : 'local',
    path: cleanPath,
    keyBase64: cleanKey,
    iv: cleanIv,
    mimeType: String(mimeType || 'application/octet-stream').slice(0, 80) || 'application/octet-stream',
    allowedUids: normalizeAllowedUids(allowedUids, { maxLen: 50 }),
    createdAt: now,
    updatedAt: now,
  }
}

export function normalizeGuestbookPayload(uid, note = {}, { now = null } = {}) {
  const rawStamp = Number(note?.stamp)
  const safeStamp = Number.isFinite(rawStamp) ? rawStamp : 0
  return {
    ownerId: uid,
    sender: String(note?.sender || 'Ẩn danh').trim().slice(0, 70) || 'Ẩn danh',
    relation: String(note?.relation || 'Gia đình').trim().slice(0, 50),
    message: String(note?.message || '').trim().slice(0, 850),
    stamp: safeStamp,
    dateLabel: String(note?.dateLabel || '').slice(0, 32),
    createdAt: now,
  }
}

const ALLOWED_STYLE_MOODS = ['', 'romance', 'nostalgia', 'summer', 'minimal', 'midnight']
const ALLOWED_STYLE_TEXT_SIZES = ['sm', 'md', 'lg']
const ALLOWED_STYLE_FONTS = ['editorial', 'modern', 'hand']

export function normalizeAlbumStyleObj(input = {}) {
  const src = input && typeof input === 'object' ? input : {}
  const moodRaw = String(src.mood || '').trim().toLowerCase()
  const mood = ALLOWED_STYLE_MOODS.includes(moodRaw) ? moodRaw : ''
  const sizeRaw = String(src.textSize || '').trim().toLowerCase()
  const textSize = ALLOWED_STYLE_TEXT_SIZES.includes(sizeRaw) ? sizeRaw : 'md'
  const fontRaw = String(src.fontStyle || '').trim().toLowerCase()
  const fontStyle = ALLOWED_STYLE_FONTS.includes(fontRaw) ? fontRaw : 'editorial'
  const overlayNum = Number(src.bgOverlay)
  const bgOverlay =
    src.bgOverlay !== '' && src.bgOverlay !== null && src.bgOverlay !== undefined && Number.isFinite(overlayNum)
      ? Math.max(0, Math.min(85, Math.round(overlayNum)))
      : 48
  const blurNum = Number(src.bgBlur)
  const bgBlur =
    src.bgBlur !== '' && src.bgBlur !== null && src.bgBlur !== undefined && Number.isFinite(blurNum)
      ? Math.max(0, Math.min(16, Math.round(blurNum)))
      : 0
  return { mood, textSize, fontStyle, bgOverlay, bgBlur }
}

export function decodeAlbumStyleCfg(raw = '') {
  const str = String(raw || '').trim()
  if (!str) return normalizeAlbumStyleObj({})
  const out = {}
  for (const part of str.slice(0, 120).split('|')) {
    const idx = part.indexOf(':')
    if (idx <= 0) continue
    const k = part.slice(0, idx).trim()
    const v = part.slice(idx + 1).trim()
    if (k === 'm') out.mood = v
    else if (k === 's') out.textSize = v
    else if (k === 'f') out.fontStyle = v
    else if (k === 'o') out.bgOverlay = v
    else if (k === 'b') out.bgBlur = v
  }
  return normalizeAlbumStyleObj(out)
}

export function encodeAlbumStyleCfg(input = {}) {
  const s = normalizeAlbumStyleObj(input)
  const parts = []
  if (s.mood) parts.push(`m:${s.mood}`)
  if (s.textSize !== 'md') parts.push(`s:${s.textSize}`)
  if (s.fontStyle !== 'editorial') parts.push(`f:${s.fontStyle}`)
  if (s.bgOverlay !== 48) parts.push(`o:${s.bgOverlay}`)
  if (s.bgBlur !== 0) parts.push(`b:${s.bgBlur}`)
  return parts.join('|').slice(0, 120)
}

export function normalizeAlbumBaseFields(album = {}, { now = null } = {}) {
  const stripUndefinedDeep = (val) => {
    if (Array.isArray(val)) return val.filter((v) => v !== undefined).map(stripUndefinedDeep)
    if (!val || typeof val !== 'object') return val
    const out = {}
    for (const [k, v] of Object.entries(val)) {
      if (v === undefined) continue
      if (k === 'url' && typeof v === 'string' && v.startsWith('blob:')) continue
      out[k] = stripUndefinedDeep(v)
    }
    return out
  }
  const sanitizeRemoteSrc = (raw) => {
    const s = String(raw || '').trim()
    if (!s || s.startsWith('blob:')) return ''
    if (s.startsWith('data:') && s.length > 2000) return ''
    return s.slice(0, 1200)
  }
  const sanitizeAudioSrc = (raw) => {
    const s = String(raw || '').trim()
    if (!s || s.startsWith('blob:')) return ''
    if (!/^(https:\/\/|\.\/|preset:\/\/[a-z0-9-]+$)/i.test(s)) return ''
    return s.slice(0, 512)
  }
  const toNullableNumber = (val) => {
    if (val === null || val === undefined || val === '') return null
    if (typeof val?.toMillis === 'function') return val.toMillis()
    const n = Number(val)
    return Number.isFinite(n) ? n : null
  }
  const parsedYear = Number(album?.year)
  const safeYear = Number.isFinite(parsedYear) && parsedYear > 0 ? parsedYear : new Date().getFullYear()
  const category = ['solo', 'couple', 'family', 'friends', 'pets'].includes(album?.category)
    ? album.category
    : 'couple'
  const isSolo = category === 'solo'
  const cleanGallery = (Array.isArray(album?.gallery) ? album.gallery : [])
    .slice(0, 60)
    .filter((ph) => ph && typeof ph === 'object')
    .map((ph) => {
      const mediaObj =
        ph?.media && typeof ph.media === 'object' ? stripUndefinedDeep(ph.media) : null
      const safeSrc = (sanitizeRemoteSrc(ph?.src) || sanitizeRemoteSrc(mediaObj?.url)).slice(0, 1024)
      const rawType = String(ph?.type || '').trim().toLowerCase()
      const resolvedType = ['image', 'video', 'embed'].includes(rawType)
        ? rawType
        : mediaObj?.resourceType === 'video'
          ? 'video'
          : ''
      const rawPoster = sanitizeRemoteSrc(ph?.poster).slice(0, 1024)
      const safePoster = /^(https:\/\/|\.\/)/i.test(rawPoster) ? rawPoster : ''
      return {
        src: safeSrc,
        caption: String(ph?.caption || '').slice(0, 160),
        alt: String(ph?.alt || '').slice(0, 160),
        credit: String(ph?.credit || '').slice(0, 80),
        ...(mediaObj ? { media: mediaObj } : {}),
        ...(resolvedType ? { type: resolvedType } : {}),
        ...(safePoster ? { poster: safePoster } : {}),
      }
    })
  const rawCoverMedia =
    album?.coverMedia && typeof album.coverMedia === 'object'
      ? stripUndefinedDeep(album.coverMedia)
      : null
  const safeCoverUrl = sanitizeRemoteSrc(album?.cover) || sanitizeRemoteSrc(rawCoverMedia?.url)
  const coverMedia = rawCoverMedia || (safeCoverUrl ? { url: safeCoverUrl } : {})
  const rawAudioMedia =
    album?.audioMedia && typeof album.audioMedia === 'object'
      ? stripUndefinedDeep(album.audioMedia)
      : null
  const safeAudioUrl = sanitizeAudioSrc(rawAudioMedia?.url)
  const rawUnlockAt = album?.unlockAt ?? rawAudioMedia?.unlockAt ?? ''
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
    ? String(album?.unlockHint ?? rawAudioMedia?.unlockHint ?? '').trim().slice(0, 140)
    : ''
  const decodedStyle = decodeAlbumStyleCfg(rawAudioMedia?.styleCfg || '')
  const styleCfg = encodeAlbumStyleCfg({
    mood: album?.mood ?? decodedStyle.mood,
    textSize: album?.textSize ?? decodedStyle.textSize,
    fontStyle: album?.fontStyle ?? decodedStyle.fontStyle,
    bgOverlay: album?.bgOverlay ?? decodedStyle.bgOverlay,
    bgBlur: album?.bgBlur ?? decodedStyle.bgBlur,
  })
  const audioMedia = safeAudioUrl
    ? {
        url: safeAudioUrl,
        name: String(rawAudioMedia?.name || 'Nhạc nền').trim().slice(0, 120) || 'Nhạc nền',
        ...(rawAudioMedia?.mimeType
          ? { mimeType: String(rawAudioMedia.mimeType).trim().slice(0, 80) }
          : {}),
        ...(Number.isFinite(Number(rawAudioMedia?.sizeBytes)) && Number(rawAudioMedia.sizeBytes) >= 0
          ? { sizeBytes: Math.round(Number(rawAudioMedia.sizeBytes)) }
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
  const allowedParticles = ['', 'off', 'petals', 'snow', 'leaves', 'dust', 'fireflies']
  const rawParticle = String(album?.particleType || '').trim().toLowerCase()
  const particleType = allowedParticles.includes(rawParticle) ? rawParticle : ''
  const rawAllowed = Array.isArray(album?.allowedUids)
    ? album.allowedUids
    : Array.isArray(album?.allowedMembers)
      ? album.allowedMembers
      : []

  return {
    ownerDisplay: String(album?.ownerDisplay || '').slice(0, 80),
    title: String(album?.title || 'Kỷ niệm').trim().slice(0, 80) || 'Kỷ niệm',
    category,
    shareMode: isSolo
      ? 'private'
      : ['private', 'linked', 'selected'].includes(album?.shareMode)
        ? album.shareMode
        : 'linked',
    allowedUids: normalizeAllowedUids(rawAllowed, { isSolo, maxLen: 50 }),
    allowPhotoReuse: isSolo ? false : Boolean(album?.allowPhotoReuse),
    date: String(album?.date || '').slice(0, 32),
    year: safeYear,
    location: String(album?.location || 'Việt Nam').slice(0, 120),
    people: String(album?.people || '').slice(0, 120),
    surface: String(album?.surface || '#ff5b36').slice(0, 16),
    color: String(album?.color || '#14110f').slice(0, 16),
    lead: String(album?.lead || '').slice(0, 240),
    story: String(album?.story || '').slice(0, 4000),
    quote: String(album?.quote || '').slice(0, 300),
    coverMedia,
    audioMedia,
    particleType,
    gallery: cleanGallery,
    status: album?.status === 'trash' ? 'trash' : 'active',
    deletedAt: toNullableNumber(album?.deletedAt),
    updatedAt: now,
  }
}

export function normalizeEmail(input) {
  return String(input || '').trim().toLowerCase().slice(0, 120)
}

export function isGmailAddress(email) {
  const clean = normalizeEmail(email)
  return /^[a-z0-9._%+-]+@gmail\.com$/.test(clean)
}

export async function buildLookupId(identifier) {
  const clean = String(identifier || '').trim().toLowerCase()
  if (!clean) return ''
  if (clean.includes('@')) {
    const hash = await sha256ShortHex(clean)
    return `g_${hash}`
  }
  const uname = normalizeUsername(clean)
  if (!uname) return ''
  const hash = await sha256ShortHex(`username:${uname}`)
  return `u_${hash}`
}

async function ensureAuthUser(client, timeoutMs = 4500) {
  const { auth, authMod } = client || {}
  if (!auth) return null
  if (auth.currentUser) return auth.currentUser
  if (typeof auth.authStateReady === 'function') {
    let timer = null
    try {
      await Promise.race([
        auth.authStateReady(),
        new Promise((resolve) => {
          timer = setTimeout(resolve, timeoutMs)
        }),
      ])
    } catch {
      // Ignore authStateReady errors and fall back to currentUser check
    } finally {
      if (timer) clearTimeout(timer)
    }
    return auth.currentUser || null
  }
  if (typeof authMod?.onAuthStateChanged === 'function') {
    return new Promise((resolve) => {
      let done = false
      let unsub = null
      const finish = (u) => {
        if (done) return
        done = true
        clearTimeout(timer)
        if (typeof unsub === 'function') unsub()
        resolve(u || null)
      }
      const timer = setTimeout(() => finish(auth.currentUser || null), timeoutMs)
      unsub = authMod.onAuthStateChanged(auth, (u) => finish(u), () => finish(null))
    })
  }
  return auth.currentUser || null
}

export function createFirebaseProvider() {
  let cachedAdminStatus = { uid: null, isAdmin: false }

  async function isCurrentUserAdmin(client, { probeServer = false } = {}) {
    const { auth, db, fsMod } = client || {}
    const user = auth?.currentUser || (await ensureAuthUser(client))
    if (!user?.uid) {
      cachedAdminStatus = { uid: null, isAdmin: false }
      return false
    }
    const isGoogleProvider = (user.providerData || []).some((p) => p?.providerId === 'google.com')
    if (!isGoogleProvider) {
      cachedAdminStatus = { uid: user.uid, isAdmin: false }
      return false
    }
    if (cachedAdminStatus.uid === user.uid) {
      return cachedAdminStatus.isAdmin
    }
    if (typeof user.getIdTokenResult === 'function') {
      try {
        const tokenRes = await user.getIdTokenResult()
        if (tokenRes?.claims?.admin === true) {
          cachedAdminStatus = { uid: user.uid, isAdmin: true }
          return true
        }
      } catch {
        // Ignore claim read failure and fall back to server probe when explicitly requested
      }
    }
    if (!probeServer) {
      return false
    }
    try {
      const q = fsMod.query(fsMod.collection(db, 'admin_quotas'), fsMod.limit(1))
      await fsMod.getDocs(q)
      cachedAdminStatus = { uid: user.uid, isAdmin: true }
      return true
    } catch {
      cachedAdminStatus = { uid: user.uid, isAdmin: false }
      return false
    }
  }

  return {
    name: 'firebase',

    async getClient() {
      return getFirebaseClient()
    },

    async onAuthChange(callback) {
      const { auth, authMod } = await getFirebaseClient()
      return authMod.onAuthStateChanged(auth, callback)
    },

    async getCurrentAuthUser() {
      const client = await getFirebaseClient()
      return ensureAuthUser(client)
    },

    async getIdToken(forceRefresh = false) {
      const client = await getFirebaseClient()
      const user = await ensureAuthUser(client)
      if (!user || typeof user.getIdToken !== 'function') {
        throw new Error('Bạn cần đăng nhập bằng tài khoản Firebase để tải lên hoặc xóa tệp trên Cloudflare R2.')
      }
      return user.getIdToken(Boolean(forceRefresh))
    },

    async signInWithGoogle(meta = {}) {
      const { auth, authMod, googleProvider } = await getFirebaseClient()
      const res = await executeGoogleSignInHybrid({
        auth,
        authMod,
        googleProvider,
        mode: 'login',
        pendingMeta: meta,
      })
      return res.redirected ? { redirected: true } : res.user
    },

    async consumeGoogleRedirectResult() {
      const { auth, authMod } = await getFirebaseClient()
      const pending = consumePendingGoogleAuth()
      if (typeof authMod.getRedirectResult !== 'function') {
        return { user: null, pending, error: null }
      }
      try {
        const cred = await authMod.getRedirectResult(auth)
        return {
          user: cred?.user || null,
          pending,
          error: null,
        }
      } catch (err) {
        return {
          user: null,
          pending,
          error: err,
        }
      }
    },

    async registerWithPassword({ username, password, email = '', displayName = '' }) {
      const { auth, authMod } = await getFirebaseClient()
      const cleanEmail = normalizeEmail(email)
      const cleanUser = normalizeUsername(username || cleanEmail.split('@')[0])
      const authEmail = cleanEmail || `${cleanUser}@${EMAIL_DOMAIN_INTERNAL}`
      const cred = await authMod.createUserWithEmailAndPassword(auth, authEmail, password)
      const finalName = String(displayName || username || cleanUser).trim().slice(0, 60)
      if (finalName && typeof authMod.updateProfile === 'function') {
        await authMod.updateProfile(cred.user, { displayName: finalName }).catch(() => {})
      }
      return {
        user: cred.user,
        username: cleanUser,
        linkedGmail: isGmailAddress(cleanEmail) ? cleanEmail : '',
        authProvider: 'password',
      }
    },

    async signInWithPassword({ identifier, password }) {
      const { auth, authMod } = await getFirebaseClient()
      const raw = String(identifier || '').trim().toLowerCase()
      const authEmail = raw.includes('@')
        ? raw
        : `${normalizeUsername(raw)}@${EMAIL_DOMAIN_INTERNAL}`
      const cred = await authMod.signInWithEmailAndPassword(auth, authEmail, password)
      return cred.user
    },

    async linkGoogleAccount(meta = {}) {
      const { auth, authMod, googleProvider } = await getFirebaseClient()
      const user = auth.currentUser
      if (!user) throw new Error('Bạn cần đăng nhập trước khi liên kết Gmail.')
      const res = await executeGoogleSignInHybrid({
        auth,
        authMod,
        googleProvider,
        mode: 'link',
        currentUser: user,
        pendingMeta: meta,
      })
      return res.redirected ? { redirected: true } : res.user
    },

    async signOut() {
      cachedAdminStatus = { uid: null, isAdmin: false }
      const { auth, authMod } = await getFirebaseClient()
      return authMod.signOut(auth)
    },

    async getUserProfile(uid) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const path = `users/${uid}`
      try {
        const snap = await fsMod.getDoc(fsMod.doc(db, 'users', uid))
        trackDailyFirestoreUsage({ reads: 1 })
        return snap.exists() ? snap.data() : null
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.GET, path)
      }
    },

    async saveUserProfile(profile) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const uid = auth.currentUser?.uid
      if (!uid) throw new Error('Chưa đăng nhập.')
      const path = `users/${uid}`
      const now = fsMod.serverTimestamp()
      let attemptedOp = OperationType.GET
      try {
        const ref = fsMod.doc(db, 'users', uid)
        const snap = await fsMod.getDoc(ref)
        trackDailyFirestoreUsage({ reads: 1 })
        const emailVerified = Boolean(auth.currentUser?.emailVerified)

        if (!snap.exists()) {
          attemptedOp = OperationType.CREATE
          const docData = normalizeUserProfileData(uid, profile, {
            isUpdate: false,
            emailVerified,
            now,
          })
          await fsMod.setDoc(ref, docData)
          trackDailyFirestoreUsage({ writes: 1 })
          return { ...docData, createdAt: Date.now(), updatedAt: Date.now() }
        }

        attemptedOp = OperationType.UPDATE
        const patch = normalizeUserProfileData(uid, profile, {
          isUpdate: true,
          existingData: snap.data(),
          emailVerified,
          now,
        })
        await fsMod.updateDoc(ref, patch)
        trackDailyFirestoreUsage({ writes: 1 })
        return { ...snap.data(), ...patch, updatedAt: Date.now() }
      } catch (err) {
        handleFirestoreError(auth, err, attemptedOp, path)
      }
    },

    async registerDirectoryEntry(identifier, { kind, displayName, code, accent = '#ff5b36' }) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const uid = auth.currentUser?.uid
      if (!uid) return null
      const lookupId = await buildLookupId(identifier)
      if (!lookupId) return null
      const path = `userDirectory/${lookupId}`
      try {
        const ref = fsMod.doc(db, 'userDirectory', lookupId)
        const snap = await fsMod.getDoc(ref)
        const entry = {
          uid,
          displayName: String(displayName || 'Thành viên').trim().slice(0, 60),
          code: String(code || 'T').trim().toUpperCase().slice(0, 2),
          kind: kind === 'gmail' ? 'gmail' : 'username',
          accent: /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : '#ff5b36',
          updatedAt: fsMod.serverTimestamp(),
        }
        if (!snap.exists()) {
          await fsMod.setDoc(ref, entry)
        } else if (snap.data().uid === uid) {
          await fsMod.updateDoc(ref, {
            displayName: entry.displayName,
            code: entry.code,
            accent: entry.accent,
            updatedAt: entry.updatedAt,
          })
        }
        return lookupId
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.WRITE, path)
      }
    },

    async findAccountByIdentifier(identifier) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const lookupId = await buildLookupId(identifier)
      if (!lookupId) return null
      const path = `userDirectory/${lookupId}`
      try {
        const snap = await fsMod.getDoc(fsMod.doc(db, 'userDirectory', lookupId))
        return snap.exists() ? { lookupId, ...snap.data() } : null
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.GET, path)
      }
    },

    async syncAuthHint({ email, providerIds = [] }) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const uid = auth.currentUser?.uid
      const cleanEmail = normalizeEmail(email)
      if (!uid || !cleanEmail) return null
      const lookupId = await buildLookupId(cleanEmail)
      if (!lookupId || !lookupId.startsWith('g_')) return null
      const allowedProviders = [
        ...new Set(
          (Array.isArray(providerIds) ? providerIds : []).filter(
            (id) => id === 'google.com' || id === 'password',
          ),
        ),
      ].slice(0, 2)
      if (!allowedProviders.length) return null
      const hasPassword = allowedProviders.includes('password')
      const path = `authHints/${lookupId}`
      try {
        const ref = fsMod.doc(db, 'authHints', lookupId)
        const snap = await fsMod.getDoc(ref)
        if (!snap.exists()) {
          await fsMod.setDoc(ref, {
            uid,
            hasPassword,
            providers: allowedProviders,
            updatedAt: fsMod.serverTimestamp(),
          })
          return { lookupId, hasPassword, providers: allowedProviders }
        }
        const cur = snap.data() || {}
        if (cur.uid !== uid) return null
        const curProviders = Array.isArray(cur.providers) ? [...cur.providers].sort().join(',') : ''
        const nextProviders = [...allowedProviders].sort().join(',')
        if (cur.hasPassword === hasPassword && curProviders === nextProviders) {
          return { lookupId, hasPassword, providers: allowedProviders, unchanged: true }
        }
        await fsMod.updateDoc(ref, {
          hasPassword,
          providers: allowedProviders,
          updatedAt: fsMod.serverTimestamp(),
        })
        return { lookupId, hasPassword, providers: allowedProviders }
      } catch {
        // Non-blocking while authHints rules may not yet be published to Firebase Console
        return null
      }
    },

    async getAuthHint(email) {
      const cleanEmail = normalizeEmail(email)
      if (!cleanEmail) return null
      const lookupId = await buildLookupId(cleanEmail)
      if (!lookupId || !lookupId.startsWith('g_')) return null
      try {
        const { db, fsMod } = await getFirebaseClient()
        const snap = await fsMod.getDoc(fsMod.doc(db, 'authHints', lookupId))
        return snap.exists() ? snap.data() : null
      } catch {
        // Fall back gracefully when offline or before rules are published
        return null
      }
    },

    async saveMediaKey({ id, provider, path, keyBase64, iv, mimeType, allowedUids = [] }) {
      const client = await getFirebaseClient()
      const { auth, db, fsMod } = client
      const user = await ensureAuthUser(client)
      const uid = user?.uid
      if (!uid) throw new Error('Phiên đăng nhập Firebase chưa sẵn sàng hoặc đã hết hạn. Vui lòng đăng nhập lại để lưu khóa giải mã.')
      const keyId = String(id || generateSecureId('mk', 24))
      const docPath = `mediaKeys/${keyId}`
      try {
        const ref = fsMod.doc(db, 'mediaKeys', keyId)
        const now = fsMod.serverTimestamp()
        const payload = normalizeMediaKeyPayload(
          uid,
          { provider, path, keyBase64, iv, mimeType, allowedUids },
          { now },
        )
        await fsMod.setDoc(ref, payload)
        return keyId
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.CREATE, docPath)
      }
    },

    async loadMediaKey(keyId) {
      const client = await getFirebaseClient()
      const { auth, db, fsMod } = client
      if (!keyId) return null
      await ensureAuthUser(client)
      const docPath = `mediaKeys/${keyId}`
      try {
        const snap = await fsMod.getDoc(fsMod.doc(db, 'mediaKeys', keyId))
        return snap.exists() ? { id: snap.id, ...snap.data() } : null
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.GET, docPath)
      }
    },

    async saveRecord(collectionName, id, data) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const uid = auth.currentUser?.uid
      if (!uid) throw new Error('Cần đăng nhập để lưu dữ liệu lên Firestore.')
      const docPath = `${collectionName}/${id}`
      try {
        const ref = fsMod.doc(db, collectionName, id)
        const snap = await fsMod.getDoc(ref)
        const now = fsMod.serverTimestamp()
        if (!snap.exists()) {
          await fsMod.setDoc(ref, { ...data, createdAt: now, updatedAt: now })
        } else {
          await fsMod.updateDoc(ref, { ...data, updatedAt: now })
        }
        return { id, ...data }
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.WRITE, docPath)
      }
    },

    async loadRecord(collectionName, id) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const docPath = `${collectionName}/${id}`
      try {
        const snap = await fsMod.getDoc(fsMod.doc(db, collectionName, id))
        return snap.exists() ? { id: snap.id, ...snap.data() } : null
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.GET, docPath)
      }
    },

    async listLinksForUser(uid) {
      const { auth, db, fsMod } = await getFirebaseClient()
      if (!uid) return []
      try {
        const q = fsMod.query(
          fsMod.collection(db, 'links'),
          fsMod.where('participants', 'array-contains', uid),
          fsMod.limit(50),
        )
        const snap = await fsMod.getDocs(q)
        return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.LIST, 'links')
      }
    },

    async createLinkInvite({ scope, targetUid, aName, bName }) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const uid = auth.currentUser?.uid
      if (!uid) throw new Error('Bạn cần đăng nhập để gửi lời mời.')
      const participants = [uid, targetUid].sort()
      const linkId = `link-${scope}-${participants.join('__')}`.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128)
      const path = `links/${linkId}`
      try {
        const ref = fsMod.doc(db, 'links', linkId)
        const now = fsMod.serverTimestamp()
        await fsMod.setDoc(ref, {
          scope,
          participants,
          requestedBy: uid,
          status: 'pending',
          aName: String(aName || '').slice(0, 60),
          bName: String(bName || '').slice(0, 60),
          createdAt: now,
          updatedAt: now,
        })
        return { id: linkId, scope, participants, requestedBy: uid, status: 'pending', aName, bName }
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.CREATE, path)
      }
    },

    async getSignInMethodsForEmail(email) {
      const { auth, authMod } = await getFirebaseClient()
      const cleanEmail = normalizeEmail(email)
      if (!cleanEmail || typeof authMod.fetchSignInMethodsForEmail !== 'function') return []
      try {
        const methods = await authMod.fetchSignInMethodsForEmail(auth, cleanEmail)
        return Array.isArray(methods) ? methods : []
      } catch {
        return []
      }
    },

    async sendPasswordResetEmail(email) {
      const { auth, authMod } = await getFirebaseClient()
      const cleanEmail = normalizeEmail(email)
      if (!cleanEmail) throw new Error('Vui lòng nhập địa chỉ Gmail hợp lệ.')
      if (typeof authMod.sendPasswordResetEmail !== 'function') {
        throw new Error('Nhà cung cấp xác thực chưa hỗ trợ gửi email đặt lại mật khẩu.')
      }
      const hint = await this.getAuthHint(cleanEmail)
      if (
        hint &&
        (hint.hasPassword === false ||
          (Array.isArray(hint.providers) &&
            hint.providers.includes('google.com') &&
            !hint.providers.includes('password')))
      ) {
        const err = new Error(
          'Tài khoản này chưa có mật khẩu (đang đăng nhập bằng Google). Vui lòng bấm nút Tiếp tục với Google để đăng nhập.',
        )
        err.code = 'auth/google-only-account'
        throw err
      }
      if (!hint && typeof authMod.fetchSignInMethodsForEmail === 'function') {
        try {
          const methods = await authMod.fetchSignInMethodsForEmail(auth, cleanEmail)
          if (
            Array.isArray(methods) &&
            methods.includes('google.com') &&
            !methods.includes('password')
          ) {
            const err = new Error(
              'Tài khoản này chưa có mật khẩu (đang đăng nhập bằng Google). Vui lòng bấm nút Tiếp tục với Google để đăng nhập.',
            )
            err.code = 'auth/google-only-account'
            throw err
          }
        } catch (err) {
          if (err?.code === 'auth/google-only-account') throw err
        }
      }
      if (typeof auth.useDeviceLanguage === 'function') {
        auth.useDeviceLanguage()
      }
      if (!auth.languageCode) {
        auth.languageCode = 'vi'
      }
      const origin = typeof globalThis.location?.origin === 'string' ? globalThis.location.origin : ''
      const actionCodeSettings =
        origin && /^https?:\/\//i.test(origin)
          ? { url: `${origin}/?mode=resetPassword`, handleCodeInApp: false }
          : null
      if (actionCodeSettings) {
        try {
          await authMod.sendPasswordResetEmail(auth, cleanEmail, actionCodeSettings)
          return { ok: true, email: cleanEmail }
        } catch (err) {
          const code = String(err?.code || '')
          if (code !== 'auth/unauthorized-continue-uri' && code !== 'auth/invalid-continue-uri') {
            throw err
          }
        }
      }
      await authMod.sendPasswordResetEmail(auth, cleanEmail)
      return { ok: true, email: cleanEmail }
    },

    async verifyPasswordResetCode(oobCode) {
      const { auth, authMod } = await getFirebaseClient()
      const cleanCode = String(oobCode || '').trim()
      if (!cleanCode) {
        const err = new Error('Liên kết đặt lại mật khẩu thiếu mã xác thực.')
        err.code = 'auth/invalid-action-code'
        throw err
      }
      if (typeof authMod.verifyPasswordResetCode !== 'function') {
        throw new Error('Nhà cung cấp xác thực chưa hỗ trợ xác minh mã đặt lại mật khẩu.')
      }
      return authMod.verifyPasswordResetCode(auth, cleanCode)
    },

    async confirmPasswordReset(oobCode, newPassword) {
      const { auth, authMod } = await getFirebaseClient()
      const cleanCode = String(oobCode || '').trim()
      const cleanPw = String(newPassword || '')
      if (!cleanCode) {
        const err = new Error('Liên kết đặt lại mật khẩu thiếu mã xác thực.')
        err.code = 'auth/invalid-action-code'
        throw err
      }
      if (cleanPw.length < 6) {
        throw new Error('Mật khẩu mới cần ít nhất 6 ký tự.')
      }
      if (typeof authMod.confirmPasswordReset !== 'function') {
        throw new Error('Nhà cung cấp xác thực chưa hỗ trợ đặt lại mật khẩu trực tiếp.')
      }
      await authMod.confirmPasswordReset(auth, cleanCode, cleanPw)
      return { ok: true }
    },

    async changePassword(currentPassword, newPassword) {
      const { auth, authMod } = await getFirebaseClient()
      const user = auth.currentUser
      if (!user) throw new Error('Bạn cần đăng nhập để đổi mật khẩu.')
      if (!user.email || !(user.providerData || []).some((p) => p.providerId === 'password')) {
        throw new Error('Tài khoản đăng nhập bằng Google không dùng mật khẩu riêng. Hãy đổi mật khẩu trong Tài khoản Google của bạn.')
      }
      if (String(newPassword || '').length < 6) {
        throw new Error('Mật khẩu mới cần ít nhất 6 ký tự.')
      }
      if (typeof authMod.EmailAuthProvider?.credential === 'function' && typeof authMod.reauthenticateWithCredential === 'function') {
        const cred = authMod.EmailAuthProvider.credential(user.email, String(currentPassword || ''))
        await authMod.reauthenticateWithCredential(user, cred)
      }
      if (typeof authMod.updatePassword !== 'function') {
        throw new Error('Trình duyệt chưa hỗ trợ đổi mật khẩu trực tiếp.')
      }
      await authMod.updatePassword(user, String(newPassword))
      return { ok: true }
    },

    async getAdminQuota(uid) {
      const client = await getFirebaseClient()
      const { auth, db, fsMod } = client
      const user = auth?.currentUser || (await ensureAuthUser(client))
      const targetUid = String(uid || user?.uid || '').trim()
      if (!user?.uid || !targetUid) return null
      const isSelf = targetUid === user.uid
      if (!isSelf && !(await isCurrentUserAdmin(client))) return null
      const docPath = `admin_quotas/${targetUid}`
      try {
        const snap = await fsMod.getDoc(fsMod.doc(db, 'admin_quotas', targetUid))
        trackDailyFirestoreUsage({ reads: 1 })
        return snap.exists() ? { uid: snap.id, ...snap.data() } : null
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.GET, docPath)
      }
    },

    async ensureAdminQuota(userMeta = {}) {
      const client = await getFirebaseClient()
      const { auth, db, fsMod } = client
      const user = auth?.currentUser || (await ensureAuthUser(client))
      const uid = String(userMeta.uid || user?.uid || '').trim()
      if (!user?.uid || !uid) return null
      const isSelf = uid === user.uid
      if (!isSelf && !(await isCurrentUserAdmin(client))) return null
      const docPath = `admin_quotas/${uid}`
      try {
        const ref = fsMod.doc(db, 'admin_quotas', uid)
        const snap = await fsMod.getDoc(ref)
        trackDailyFirestoreUsage({ reads: 1 })
        if (snap.exists()) {
          return { uid: snap.id, ...snap.data() }
        }
        // firestore.rules disallows create when isAdmin() is true; skip silently for admin accounts without a quota doc
        if (await isCurrentUserAdmin(client)) {
          return null
        }
        const now = fsMod.serverTimestamp()
        const quotaDoc = {
          uid,
          username: ensureValidUsername(userMeta.username || user.displayName || uid.slice(0, 12), uid),
          email: normalizeEmail(userMeta.email || userMeta.linkedGmail || user.email || ''),
          storageUsedBytes: 0,
          storageLimitBytes: Math.min(52428800, SECURITY_CONFIG.quotas.defaultStorageLimitBytes),
          dailyUploadCount: 0,
          dailyUploadLimit: Math.min(20, SECURITY_CONFIG.quotas.defaultDailyUploadLimit),
          dailyUploadDate: getTodayKey(),
          trafficViews: 0,
          allowedModes: [...SECURITY_CONFIG.manageableModes],
          status: 'active',
          deletedAt: null,
          lastActiveAt: now,
          createdAt: now,
          updatedAt: now,
        }
        await fsMod.setDoc(ref, quotaDoc)
        trackDailyFirestoreUsage({ writes: 1 })
        return {
          ...quotaDoc,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          lastActiveAt: Date.now(),
        }
      } catch (err) {
        if (err?.code === 'permission-denied') return null
        handleFirestoreError(auth, err, OperationType.WRITE, docPath)
      }
    },

    async checkIsServerAdmin() {
      try {
        const client = await getFirebaseClient()
        return await isCurrentUserAdmin(client, { probeServer: true })
      } catch {
        return false
      }
    },

    async listAdminQuotasPage({ limitCount = 200, cursor = null } = {}) {
      const client = await getFirebaseClient()
      if (!(await isCurrentUserAdmin(client))) {
        return { items: [], nextCursor: null, hasMore: false }
      }
      const { auth, db, fsMod } = client
      const safeLimit = Math.max(1, Math.min(500, Math.floor(Number(limitCount) || 200)))
      try {
        const constraints = [fsMod.orderBy(fsMod.documentId())]
        if (cursor) constraints.push(fsMod.startAfter(cursor))
        constraints.push(fsMod.limit(safeLimit + 1))
        const q = fsMod.query(fsMod.collection(db, 'admin_quotas'), ...constraints)
        const snap = await fsMod.getDocs(q)
        trackDailyFirestoreUsage({ reads: Math.max(1, snap.docs.length) })
        const hasMore = snap.docs.length > safeLimit
        const pageDocs = hasMore ? snap.docs.slice(0, safeLimit) : snap.docs
        const lastDoc = pageDocs[pageDocs.length - 1] || null
        return {
          items: pageDocs.map((d) => ({ uid: d.id, ...d.data() })),
          nextCursor: hasMore && lastDoc ? lastDoc : null,
          hasMore,
        }
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.LIST, 'admin_quotas')
      }
    },

    async listAdminQuotas() {
      const page = await this.listAdminQuotasPage({ limitCount: 200, cursor: null })
      return page.items
    },

    async updateAdminQuota(uid, patch = {}, { asAdmin = false } = {}) {
      const client = await getFirebaseClient()
      const { auth, db, fsMod } = client
      const user = auth?.currentUser || (await ensureAuthUser(client))
      const targetUid = String(uid || '').trim()
      if (!user?.uid || !targetUid) throw new Error('Thiếu mã tài khoản cần cập nhật hạn mức.')
      if (asAdmin) {
        if (!(await isCurrentUserAdmin(client))) return null
      } else if (targetUid !== user.uid && !(await isCurrentUserAdmin(client))) {
        return null
      }
      const docPath = `admin_quotas/${targetUid}`
      const allowedKeys = asAdmin
        ? ['storageLimitBytes', 'dailyUploadLimit', 'allowedModes', 'status', 'deletedAt', 'deletionSource']
        : ['storageUsedBytes', 'dailyUploadCount', 'dailyUploadDate', 'trafficViews', 'username', 'email']
      const cleanPatch = {}
      for (const key of allowedKeys) {
        if (key in patch && patch[key] !== undefined) {
          cleanPatch[key] = patch[key]
        }
      }
      if ('username' in cleanPatch) {
        cleanPatch.username = ensureValidUsername(cleanPatch.username, targetUid)
      }
      if ('email' in cleanPatch) {
        cleanPatch.email = normalizeEmail(cleanPatch.email)
      }
      if ('dailyUploadDate' in cleanPatch) {
        cleanPatch.dailyUploadDate = String(cleanPatch.dailyUploadDate || '').slice(0, 16)
      }
      if (!asAdmin && patch.touchLastActive !== false) {
        cleanPatch.lastActiveAt = fsMod.serverTimestamp()
      }
      cleanPatch.updatedAt = fsMod.serverTimestamp()
      try {
        const ref = fsMod.doc(db, 'admin_quotas', targetUid)
        await fsMod.updateDoc(ref, cleanPatch)
        trackDailyFirestoreUsage({ writes: 1 })
        return { uid: targetUid, ...cleanPatch }
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.UPDATE, docPath)
      }
    },

    async requestAccountDeletion(uid, now = Date.now()) {
      const client = await getFirebaseClient()
      const { auth, db, fsMod } = client
      const user = auth?.currentUser || (await ensureAuthUser(client))
      const targetUid = String(uid || user?.uid || '').trim()
      if (!user?.uid || !targetUid) throw new Error('Thiếu mã tài khoản.')
      const isSelf = targetUid === user.uid
      if (!isSelf && !(await isCurrentUserAdmin(client))) return null
      const docPath = `admin_quotas/${targetUid}`
      try {
        const ref = fsMod.doc(db, 'admin_quotas', targetUid)
        const patch = {
          status: 'trash',
          deletedAt: Number(now || Date.now()),
          deletionSource: 'user_request',
          updatedAt: fsMod.serverTimestamp(),
        }
        await fsMod.updateDoc(ref, patch)
        trackDailyFirestoreUsage({ writes: 1 })
        return { uid: targetUid, ...patch, updatedAt: Date.now() }
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.UPDATE, docPath)
      }
    },

    async incrementTrafficViews(uid) {
      const client = await getFirebaseClient()
      const { auth, db, fsMod } = client
      const user = auth?.currentUser || (await ensureAuthUser(client))
      const targetUid = String(uid || user?.uid || '').trim()
      if (!user?.uid || !targetUid) return null
      const isSelf = targetUid === user.uid
      if (!isSelf && !(await isCurrentUserAdmin(client))) return null
      const docPath = `admin_quotas/${targetUid}`
      try {
        const ref = fsMod.doc(db, 'admin_quotas', targetUid)
        const snap = await fsMod.getDoc(ref)
        trackDailyFirestoreUsage({ reads: 1 })
        if (!snap.exists()) return null
        const current = Number(snap.data().trafficViews || 0)
        await fsMod.updateDoc(ref, {
          trafficViews: current + 1,
          lastActiveAt: fsMod.serverTimestamp(),
          updatedAt: fsMod.serverTimestamp(),
        })
        trackDailyFirestoreUsage({ writes: 1 })
        return current + 1
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.UPDATE, docPath)
      }
    },

    async savePrivateAlbum(albumId, encryptedEnvelope = {}, options = {}) {
      const client = await getFirebaseClient()
      const { auth, db, fsMod } = client
      const user = await ensureAuthUser(client)
      const uid = user?.uid
      if (!uid) throw new Error('Cần đăng nhập để lưu album riêng tư mã hóa.')
      const id = String(albumId || generateSecureId('prv', 24)).replace(/[^a-zA-Z0-9_\-]/g, '_')
      const docPath = `private_albums/${id}`
      const ref = fsMod.doc(db, 'private_albums', id)
      const now = fsMod.serverTimestamp()
      const payload = normalizePrivateAlbumPayload(encryptedEnvelope, { now })
      const createPayload = { id, ownerId: uid, ...payload, createdAt: now }
      const doCreate = () => fsMod.setDoc(ref, createPayload)
      const doUpdate = () => fsMod.updateDoc(ref, payload)
      let attemptedOp = options.knownExists === true ? OperationType.UPDATE : OperationType.CREATE
      try {
        if (options.knownExists === true) {
          try {
            await doUpdate()
          } catch (updErr) {
            if (updErr?.code === 'not-found') {
              attemptedOp = OperationType.CREATE
              await doCreate()
            } else {
              throw updErr
            }
          }
        } else if (options.knownExists === false) {
          await doCreate()
        } else {
          try {
            await doCreate()
          } catch (createErr) {
            if (createErr?.code === 'already-exists') {
              attemptedOp = OperationType.UPDATE
              await doUpdate()
            } else {
              throw createErr
            }
          }
        }
        return { id, ownerId: uid, ...payload }
      } catch (err) {
        handleFirestoreError(auth, err, attemptedOp, docPath)
      }
    },

    async loadPrivateAlbum(albumId) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const id = String(albumId || '').trim()
      if (!id) return null
      const docPath = `private_albums/${id}`
      try {
        const snap = await fsMod.getDoc(fsMod.doc(db, 'private_albums', id))
        return snap.exists() ? { id: snap.id, ...snap.data() } : null
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.GET, docPath)
      }
    },

    async saveAlbumToCloud(album, options = {}) {
      const client = await getFirebaseClient()
      const { auth, db, fsMod } = client
      const user = await ensureAuthUser(client)
      const uid = user?.uid
      if (!uid) {
        throw new Error('Phiên đăng nhập Firebase chưa sẵn sàng hoặc đã hết hạn. Vui lòng đăng nhập lại để đồng bộ album.')
      }
      const id = String(album?.id || '')
        .replace(/[^a-zA-Z0-9_\-]/g, '-')
        .slice(0, 128)
      if (!id) throw new Error('Thiếu mã album để đồng bộ lên Cloud.')
      const parsedPrice = Number(album?.priceVnd)
      const safePrice = Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0
      const docPath = `albums/${id}`
      const baseFields = normalizeAlbumBaseFields(album, { now: fsMod.serverTimestamp() })
      const createPayload = {
        id,
        ownerId: uid,
        ...baseFields,
        isPaid: false,
        planName: String(album?.planName || '').slice(0, 80),
        priceVnd: safePrice,
        paidAt: null,
        createdAt: fsMod.serverTimestamp(),
      }
      const ref = fsMod.doc(db, 'albums', id)
      const doCreate = async () => {
        await fsMod.setDoc(ref, createPayload)
        trackDailyFirestoreUsage({ writes: 1 })
      }
      const doUpdate = async () => {
        await fsMod.updateDoc(ref, baseFields)
        trackDailyFirestoreUsage({ writes: 1 })
      }
      let attemptedOp = options.knownExists === true ? OperationType.UPDATE : OperationType.CREATE
      try {
        if (options.knownExists === true) {
          try {
            await doUpdate()
            return { id, ownerId: uid, ...baseFields }
          } catch (updErr) {
            if (updErr?.code === 'not-found') {
              attemptedOp = OperationType.CREATE
              await doCreate()
              return { id, ownerId: uid, ...baseFields, isPaid: false }
            }
            throw updErr
          }
        }
        if (options.knownExists === false) {
          await doCreate()
          return { id, ownerId: uid, ...baseFields, isPaid: false }
        }
        try {
          await doCreate()
          return { id, ownerId: uid, ...baseFields, isPaid: false }
        } catch (createErr) {
          if (createErr?.code === 'already-exists') {
            attemptedOp = OperationType.UPDATE
            await doUpdate()
            return { id, ownerId: uid, ...baseFields }
          }
          throw createErr
        }
      } catch (err) {
        handleFirestoreError(auth, err, attemptedOp, docPath)
      }
    },

    async listAlbumsForUser(uid) {
      const client = await getFirebaseClient()
      const { auth, db, fsMod } = client
      const user = await ensureAuthUser(client)
      const targetUid = String(uid || user?.uid || '').trim()
      if (!targetUid) return []
      if (!user?.uid) {
        throw new Error('Phiên đăng nhập Firebase đã hết hạn trên thiết bị này. Vui lòng đăng nhập lại để tải dữ liệu Cloud.')
      }
      try {
        const col = fsMod.collection(db, 'albums')
        const ownedQ = fsMod.query(col, fsMod.where('ownerId', '==', targetUid), fsMod.limit(100))
        const sharedQ = fsMod.query(
          col,
          fsMod.where('allowedUids', 'array-contains', targetUid),
          fsMod.limit(100),
        )
        const [ownedRes, sharedRes] = await Promise.allSettled([
          fsMod.getDocs(ownedQ),
          fsMod.getDocs(sharedQ),
        ])
        if (ownedRes.status === 'rejected') {
          throw ownedRes.reason
        }
        const byId = new Map()
        let readCount = 0
        for (const res of [ownedRes, sharedRes]) {
          if (res.status !== 'fulfilled') continue
          readCount += Math.max(1, res.value.docs.length)
          for (const d of res.value.docs) {
            byId.set(d.id, { id: d.id, ...d.data() })
          }
        }
        trackDailyFirestoreUsage({ reads: readCount })
        return [...byId.values()]
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.LIST, 'albums')
      }
    },

    async saveGuestbookNoteToCloud(note) {
      const client = await getFirebaseClient()
      const { auth, db, fsMod } = client
      const user = await ensureAuthUser(client)
      const uid = user?.uid
      if (!uid) {
        throw new Error('Phiên đăng nhập Firebase chưa sẵn sàng hoặc đã hết hạn. Vui lòng đăng nhập lại để đồng bộ sổ lưu bút.')
      }
      const id = String(note?.id || generateSecureId('note', 22))
        .replace(/[^a-zA-Z0-9_\-]/g, '_')
        .slice(0, 128)
      const docPath = `guestbook/${id}`
      const payload = normalizeGuestbookPayload(uid, note, { now: fsMod.serverTimestamp() })
      if (!payload.message) return null
      try {
        await fsMod.setDoc(fsMod.doc(db, 'guestbook', id), payload)
        trackDailyFirestoreUsage({ writes: 1 })
        return { id, ...payload, createdAt: Number(note?.createdAt || Date.now()) }
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.CREATE, docPath)
      }
    },

    async listGuestbookForUser(uid) {
      const client = await getFirebaseClient()
      const { auth, db, fsMod } = client
      const user = await ensureAuthUser(client)
      const targetUid = String(uid || user?.uid || '').trim()
      if (!targetUid) return []
      if (!user?.uid) {
        throw new Error('Phiên đăng nhập Firebase đã hết hạn trên thiết bị này. Vui lòng đăng nhập lại để tải sổ lưu bút Cloud.')
      }
      try {
        const q = fsMod.query(
          fsMod.collection(db, 'guestbook'),
          fsMod.where('ownerId', '==', targetUid),
          fsMod.limit(100),
        )
        const snap = await fsMod.getDocs(q)
        trackDailyFirestoreUsage({ reads: Math.max(1, snap.docs.length) })
        return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.LIST, 'guestbook')
      }
    },

    async loadMemberPrefsFromCloud(uid) {
      const client = await getFirebaseClient()
      const { auth, db, fsMod } = client
      const user = await ensureAuthUser(client)
      const targetUid = String(uid || user?.uid || '').trim()
      if (!targetUid || !user?.uid || targetUid !== user.uid) return null
      const docPath = `memberPrefs/${targetUid}`
      try {
        const snap = await fsMod.getDoc(fsMod.doc(db, 'memberPrefs', targetUid))
        trackDailyFirestoreUsage({ reads: 1 })
        return snap.exists() ? { id: snap.id, ...snap.data() } : null
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.GET, docPath)
      }
    },

    async saveMemberPrefsToCloud(patch = {}) {
      const client = await getFirebaseClient()
      const { auth, db, fsMod } = client
      const user = await ensureAuthUser(client)
      const uid = user?.uid
      if (!uid) {
        throw new Error('Phiên đăng nhập Firebase chưa sẵn sàng. Vui lòng đăng nhập lại để đồng bộ thiết lập.')
      }
      const allowedCats = new Set(['solo', 'couple', 'family', 'friends', 'pets'])
      const sanitizeFeatured = (raw) => {
        const out = {}
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
        for (const [k, v] of Object.entries(raw)) {
          if (!allowedCats.has(k)) continue
          const id = String(v || '').trim().slice(0, 128)
          if (id) out[k] = id
        }
        return out
      }
      const sanitizePrefsMap = (raw) => {
        const out = {}
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
        for (const [k, v] of Object.entries(raw)) {
          if (!k || k.length > 64 || v === undefined) continue
          if (k === 'featuredAlbumByCategory') {
            out.featuredAlbumByCategory = sanitizeFeatured(v)
          } else if (typeof v === 'string') {
            if (v.length <= 256) out[k] = v
          } else if (typeof v === 'number') {
            if (Number.isFinite(v)) out[k] = v
          } else if (typeof v === 'boolean' || v === null) {
            out[k] = v
          }
        }
        return out
      }
      const docPath = `memberPrefs/${uid}`
      const ref = fsMod.doc(db, 'memberPrefs', uid)
      try {
        const snap = await fsMod.getDoc(ref)
        trackDailyFirestoreUsage({ reads: 1 })
        const existingData = snap.exists() ? snap.data() || {} : {}
        const existingPrefs =
          existingData.prefs && typeof existingData.prefs === 'object' ? existingData.prefs : {}
        const cleanPatch = sanitizePrefsMap(patch)
        const mergedPrefs = { ...existingPrefs, ...cleanPatch }
        if ('featuredAlbumByCategory' in cleanPatch) {
          mergedPrefs.featuredAlbumByCategory = cleanPatch.featuredAlbumByCategory
        }
        if (snap.exists()) {
          await fsMod.updateDoc(ref, {
            prefs: mergedPrefs,
            updatedAt: fsMod.serverTimestamp(),
          })
        } else {
          await fsMod.setDoc(ref, {
            ownerId: uid,
            prefs: mergedPrefs,
            updatedAt: fsMod.serverTimestamp(),
          })
        }
        trackDailyFirestoreUsage({ writes: 1 })
        return { id: uid, ownerId: uid, prefs: mergedPrefs }
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.WRITE, docPath)
      }
    },

    async getPublicAlbumById(albumId) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const id = String(albumId || '').trim()
      if (!id) return null
      const docPath = `albums/${id}`
      try {
        const snap = await fsMod.getDoc(fsMod.doc(db, 'albums', id))
        trackDailyFirestoreUsage({ reads: 1 })
        return snap.exists() ? { id: snap.id, ...snap.data() } : null
      } catch (err) {
        if (err?.code === 'permission-denied') return null
        handleFirestoreError(auth, err, OperationType.GET, docPath)
      }
    },

    async listAlbumsForAdminPage({ limitCount = 200, cursor = null } = {}) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const safeLimit = Math.max(1, Math.min(500, Math.floor(Number(limitCount) || 200)))
      try {
        const constraints = [fsMod.orderBy(fsMod.documentId())]
        if (cursor) constraints.push(fsMod.startAfter(cursor))
        constraints.push(fsMod.limit(safeLimit + 1))
        const q = fsMod.query(fsMod.collection(db, 'albums'), ...constraints)
        const snap = await fsMod.getDocs(q)
        trackDailyFirestoreUsage({ reads: Math.max(1, snap.docs.length) })
        const hasMore = snap.docs.length > safeLimit
        const pageDocs = hasMore ? snap.docs.slice(0, safeLimit) : snap.docs
        const lastDoc = pageDocs[pageDocs.length - 1] || null
        return {
          items: pageDocs.map((d) => ({ id: d.id, ...d.data() })),
          nextCursor: hasMore && lastDoc ? lastDoc : null,
          hasMore,
        }
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.LIST, 'albums')
      }
    },

    async listAlbumsForAdmin() {
      const page = await this.listAlbumsForAdminPage({ limitCount: 200, cursor: null })
      return page.items
    },

    async setAlbumPaidStatus(albumId, { isPaid, planName, priceVnd } = {}) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const id = String(albumId || '').trim()
      if (!id) throw new Error('Thiếu mã trang kỷ niệm.')
      const docPath = `albums/${id}`
      const paid = Boolean(isPaid)
      const patch = {
        isPaid: paid,
        paidAt: paid ? Date.now() : null,
        updatedAt: fsMod.serverTimestamp(),
      }
      if (planName !== undefined) patch.planName = String(planName || '').slice(0, 80)
      if (priceVnd !== undefined) patch.priceVnd = Math.max(0, Number(priceVnd || 0))
      try {
        await fsMod.updateDoc(fsMod.doc(db, 'albums', id), patch)
        trackDailyFirestoreUsage({ writes: 1 })
        return { id, ...patch }
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.UPDATE, docPath)
      }
    },

    async getSitePublicConfig() {
      const { auth, db, fsMod } = await getFirebaseClient()
      const docPath = 'site_config/public'
      try {
        const snap = await fsMod.getDoc(fsMod.doc(db, 'site_config', 'public'))
        trackDailyFirestoreUsage({ reads: 1 })
        return snap.exists() ? snap.data() : null
      } catch (err) {
        if (err?.code === 'permission-denied') return null
        handleFirestoreError(auth, err, OperationType.GET, docPath)
      }
    },

    async saveSitePublicConfig(cfg = {}) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const docPath = 'site_config/public'
      const cleanPlans = Array.isArray(cfg.plans)
        ? cfg.plans.slice(0, 5).map((pl, idx) => ({
            id: String(pl?.id || `tier-${idx + 1}`).replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 24) || `tier-${idx + 1}`,
            name: String(pl?.name || `Gói ${idx + 1}`).trim().slice(0, 60),
            priceVnd: Math.max(0, Math.round(Number(pl?.priceVnd || 0))),
            badge: String(pl?.badge || '').trim().slice(0, 40),
            desc: String(pl?.desc || '').trim().slice(0, 180),
            features: Array.isArray(pl?.features)
              ? pl.features.slice(0, 12).map((f) => String(f || '').trim().slice(0, 120)).filter(Boolean)
              : [],
          }))
        : []
      const payload = {
        ownerName: String(cfg.ownerName || '').trim().slice(0, 120),
        taxCode: String(cfg.taxCode || 'Đang cập nhật').trim().slice(0, 60),
        supportEmail: normalizeEmail(cfg.supportEmail || ''),
        supportPhone: String(cfg.supportPhone || '').trim().slice(0, 60),
        address: String(cfg.address || '').trim().slice(0, 240),
        defaultPlanName: String(cfg.defaultPlanName || '').trim().slice(0, 80),
        defaultPriceVnd: Math.max(0, Number(cfg.defaultPriceVnd || 0)),
        billingEnabled: Boolean(cfg.billingEnabled === true),
        activePlanNotice: String(cfg.activePlanNotice || '').trim().slice(0, 200),
        ...(cleanPlans.length ? { plans: cleanPlans } : {}),
        siteLocked: Boolean(cfg.siteLocked === true),
        maintenanceMessage: String(cfg.maintenanceMessage || '').trim().slice(0, 240),
        bctBadgeEnabled: Boolean(cfg.bctBadgeEnabled === true),
        bctBadgeUrl: String(cfg.bctBadgeUrl || '').trim().slice(0, 512),
        bctBadgeLink: String(cfg.bctBadgeLink || '').trim().slice(0, 512),
        bankName: String(cfg.bankName || '').trim().slice(0, 80),
        bankAccountNumber: String(cfg.bankAccountNumber || '').trim().slice(0, 60),
        bankAccountHolder: String(cfg.bankAccountHolder || '').trim().slice(0, 120),
        bankTransferPrefix: String(cfg.bankTransferPrefix || 'LKN').trim().slice(0, 24),
        bankQrUrl: String(cfg.bankQrUrl || '').trim().slice(0, 512),
        bankQrPayload: String(cfg.bankQrPayload || '').trim().slice(0, 200),
        updatedAt: fsMod.serverTimestamp(),
      }
      try {
        const ref = fsMod.doc(db, 'site_config', 'public')
        await fsMod.setDoc(ref, payload, { merge: true })
        trackDailyFirestoreUsage({ writes: 1 })
        return { ...payload, updatedAt: Date.now() }
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.WRITE, docPath)
      }
    },
  }
}
