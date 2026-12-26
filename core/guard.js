// Bộ kiểm soát bảo mật Lớp 1 (Guard):
// - Kiểm tra token Cloudflare Turnstile / Firebase App Check (tự bỏ qua nếu chưa gắn Site Key thật)
// - Khóa tạm sau tối đa 5 lần nhập sai mật khẩu / OTP (5 phút)
// - Cooldown chống spam giữa các lần gửi lưu bút, tạo phòng, upload, gửi OTP
// - Kiểm soát hạn mức dung lượng mặc định thấp (50MB) và tối đa 20 lần upload/ngày

import { isTurnstileEnabled, SECURITY_CONFIG } from '../config/security.js'

const memoryStore = new Map()
const STORAGE_KEY = 'skn_security_guard_v1'

function loadState() {
  if (typeof globalThis.localStorage !== 'undefined') {
    try {
      const raw = globalThis.localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object') return parsed
      }
    } catch {
      // Fallback sang in-memory
    }
  }
  return memoryStore.get(STORAGE_KEY) || { failures: {}, cooldowns: {}, otpWindows: {} }
}

function saveState(state) {
  memoryStore.set(STORAGE_KEY, state)
  if (typeof globalThis.localStorage !== 'undefined') {
    try {
      globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // Bỏ qua nếu localStorage đầy hoặc bị chặn
    }
  }
}

export function resetGuardState() {
  memoryStore.delete(STORAGE_KEY)
  if (typeof globalThis.localStorage !== 'undefined') {
    try {
      globalThis.localStorage.removeItem(STORAGE_KEY)
    } catch {
      // ignore
    }
  }
}

/**
 * Định dạng thời gian còn lại (mm:ss) để hiển thị thân thiện.
 */
export function formatRemainingMs(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return m > 0 ? `${m} phút ${String(s).padStart(2, '0')} giây` : `${s} giây`
}

/**
 * Kiểm tra trạng thái khóa tạm theo khóa định danh (ví dụ: login:minhan, room:abc, otp:a@gmail.com).
 */
export function checkLockout(scopeKey, now = Date.now()) {
  const state = loadState()
  const rec = state.failures?.[scopeKey]
  if (!rec) return { locked: false, remainingMs: 0, attempts: 0 }
  if (rec.lockedUntil && rec.lockedUntil > now) {
    return {
      locked: true,
      remainingMs: rec.lockedUntil - now,
      attempts: rec.count || SECURITY_CONFIG.rateLimits.maxFailedAttempts,
    }
  }
  if (rec.lockedUntil && rec.lockedUntil <= now) {
    delete state.failures[scopeKey]
    saveState(state)
    return { locked: false, remainingMs: 0, attempts: 0 }
  }
  return { locked: false, remainingMs: 0, attempts: rec.count || 0 }
}

/**
 * Ghi nhận một lần nhập sai. Đủ 5 lần sẽ khóa tạm 5 phút.
 */
export function recordFailedAttempt(scopeKey, now = Date.now()) {
  const state = loadState()
  if (!state.failures) state.failures = {}
  const max = SECURITY_CONFIG.rateLimits.maxFailedAttempts
  const lockoutMs = SECURITY_CONFIG.rateLimits.lockoutMs
  const prev = state.failures[scopeKey] || { count: 0, lockedUntil: 0 }

  if (prev.lockedUntil && prev.lockedUntil <= now) {
    prev.count = 0
    prev.lockedUntil = 0
  }

  const nextCount = (prev.count || 0) + 1
  const lockedUntil = nextCount >= max ? now + lockoutMs : 0
  state.failures[scopeKey] = { count: nextCount, lockedUntil, lastAt: now }
  saveState(state)

  return {
    locked: Boolean(lockedUntil),
    attempts: nextCount,
    remainingAttempts: Math.max(0, max - nextCount),
    remainingMs: lockedUntil ? lockedUntil - now : 0,
  }
}

export function clearFailedAttempts(scopeKey) {
  const state = loadState()
  if (state.failures && scopeKey in state.failures) {
    delete state.failures[scopeKey]
    saveState(state)
  }
}

/**
 * Kiểm tra khoảng nghỉ tối thiểu (cooldown) giữa 2 lần gửi dữ liệu mới.
 */
export function checkCooldown(action, actorKey = 'anon', now = Date.now()) {
  const cooldownMs = SECURITY_CONFIG.rateLimits.cooldownsMs[action] || 0
  if (cooldownMs <= 0) return { allowed: true, waitMs: 0 }
  const state = loadState()
  const key = `${action}:${actorKey}`
  const lastAt = Number(state.cooldowns?.[key] || 0)
  const elapsed = now - lastAt
  if (lastAt && elapsed < cooldownMs) {
    return { allowed: false, waitMs: cooldownMs - elapsed }
  }
  return { allowed: true, waitMs: 0 }
}

export function markCooldown(action, actorKey = 'anon', now = Date.now()) {
  const state = loadState()
  if (!state.cooldowns) state.cooldowns = {}
  state.cooldowns[`${action}:${actorKey}`] = now
  saveState(state)
}

/**
 * Giới hạn số lần gửi mã OTP trong 1 cửa sổ 15 phút (chống spam mail).
 */
export function checkOtpSendLimit(emailKey, now = Date.now()) {
  const state = loadState()
  if (!state.otpWindows) state.otpWindows = {}
  const windowMs = SECURITY_CONFIG.rateLimits.otpWindowMs
  const max = SECURITY_CONFIG.rateLimits.maxOtpPerWindow
  const list = Array.isArray(state.otpWindows[emailKey])
    ? state.otpWindows[emailKey].filter((ts) => now - ts < windowMs)
    : []
  state.otpWindows[emailKey] = list
  saveState(state)

  if (list.length >= max) {
    const waitMs = Math.max(0, windowMs - (now - list[0]))
    return { allowed: false, waitMs, count: list.length }
  }
  return { allowed: true, waitMs: 0, count: list.length }
}

export function markOtpSent(emailKey, now = Date.now()) {
  const state = loadState()
  if (!state.otpWindows) state.otpWindows = {}
  const windowMs = SECURITY_CONFIG.rateLimits.otpWindowMs
  const list = Array.isArray(state.otpWindows[emailKey])
    ? state.otpWindows[emailKey].filter((ts) => now - ts < windowMs)
    : []
  list.push(now)
  state.otpWindows[emailKey] = list
  saveState(state)
}

/**
 * Kiểm tra token Cloudflare Turnstile / App Check.
 * Khi chưa cấu hình Site Key thật -> tự động bỏ qua để không chặn môi trường kiểm thử.
 */
export async function verifyHumanToken(token = '', action = 'submit') {
  if (!isTurnstileEnabled()) {
    return { ok: true, skipped: true, reason: 'turnstile_not_configured' }
  }
  const cleanToken = String(token || '').trim()
  if (!cleanToken) {
    return {
      ok: false,
      skipped: false,
      reason: 'Vui lòng hoàn tất bước xác minh bạn không phải bot trước khi tiếp tục.',
    }
  }
  const endpoint = SECURITY_CONFIG.turnstile.verifyEndpoint
  if (!endpoint) {
    // Đã có siteKey nhưng chưa nối worker xác thực -> chấp nhận tạm token từ widget client
    return { ok: true, skipped: false, action, verifiedLocally: true }
  }
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: cleanToken, action }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data.success === false) {
      return { ok: false, skipped: false, reason: data.error || 'Xác minh chống bot thất bại.' }
    }
    return { ok: true, skipped: false, action }
  } catch {
    return { ok: false, skipped: false, reason: 'Không thể kết nối máy chủ xác minh chống bot.' }
  }
}

/**
 * Hàm cổng kiểm tra tổng hợp trước mọi hành động nhạy cảm:
 * register, login, createRoom, guestbook, upload, otpSend, otpVerify.
 */
export async function enforceActionGuard(action, options = {}) {
  const actorKey = String(options.actorKey || 'anon').toLowerCase()
  const now = options.now ?? Date.now()

  if (options.checkLock !== false) {
    const lock = checkLockout(`${action}:${actorKey}`, now)
    if (lock.locked) {
      return {
        allowed: false,
        code: 'LOCKED',
        message: `Thao tác tạm khóa do nhập sai quá số lần. Vui lòng thử lại sau ${formatRemainingMs(lock.remainingMs)}.`,
      }
    }
  }

  if (options.checkCooldown !== false) {
    const cd = checkCooldown(action, actorKey, now)
    if (!cd.allowed) {
      return {
        allowed: false,
        code: 'COOLDOWN',
        message: `Bạn thao tác hơi nhanh. Vui lòng chờ thêm ${formatRemainingMs(cd.waitMs)}.`,
      }
    }
  }

  if (action === 'otpSend') {
    const otpLimit = checkOtpSendLimit(actorKey, now)
    if (!otpLimit.allowed) {
      return {
        allowed: false,
        code: 'OTP_LIMIT',
        message: `Đã đạt giới hạn gửi mã xác thực. Vui lòng thử lại sau ${formatRemainingMs(otpLimit.waitMs)}.`,
      }
    }
  }

  if (options.requireHuman !== false && action !== 'login' && action !== 'otpVerify') {
    const human = await verifyHumanToken(options.humanToken, action)
    if (!human.ok) {
      return {
        allowed: false,
        code: 'BOT_CHECK_FAILED',
        message: human.reason,
      }
    }
  }

  if (options.mark !== false) {
    markCooldown(action, actorKey, now)
    if (action === 'otpSend') markOtpSent(actorKey, now)
  }

  return { allowed: true }
}

/**
 * Kiểm tra hạn mức lưu trữ và số lượt tải lên trong ngày của một tài khoản.
 */
export function getTodayKey(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10)
}

export function checkUploadQuota(quota = {}, incomingBytes = 0, now = Date.now()) {
  if (quota?.status === 'suspended' || quota?.status === 'trash') {
    return {
      allowed: false,
      code: 'ACCOUNT_SUSPENDED',
      message: 'Tài khoản đang tạm khóa hoặc chờ dọn rác, không thể tải tệp mới.',
    }
  }
  const limitBytes =
    Number(quota?.storageLimitBytes) || SECURITY_CONFIG.quotas.defaultStorageLimitBytes
  const usedBytes = Math.max(0, Number(quota?.storageUsedBytes || 0))
  const addBytes = Math.max(0, Number(incomingBytes || 0))

  if (usedBytes + addBytes > limitBytes) {
    const remainMb = Math.max(0, (limitBytes - usedBytes) / (1024 * 1024)).toFixed(1)
    return {
      allowed: false,
      code: 'STORAGE_LIMIT',
      message: `Vượt hạn mức dung lượng còn lại (${remainMb} MB). Vui lòng liên hệ Admin để nâng hạn mức.`,
    }
  }

  const today = getTodayKey(now)
  const dailyCount = quota?.dailyUploadDate === today ? Number(quota?.dailyUploadCount || 0) : 0
  const maxDaily = Number(quota?.dailyUploadLimit) || SECURITY_CONFIG.quotas.defaultDailyUploadLimit
  if (dailyCount >= maxDaily) {
    return {
      allowed: false,
      code: 'DAILY_UPLOAD_LIMIT',
      message: `Bạn đã đạt giới hạn ${maxDaily} lần tải lên trong ngày hôm nay.`,
    }
  }

  return {
    allowed: true,
    nextUsedBytes: usedBytes + addBytes,
    nextDailyCount: dailyCount + 1,
    dailyUploadDate: today,
  }
}

export function formatBytes(bytes) {
  const num = Math.max(0, Number(bytes || 0))
  if (num < 1024) return `${num} B`
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
  if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`
  return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`
}
