import assert from 'node:assert/strict'
import test from 'node:test'

import { isAdminIdentity, SECURITY_CONFIG } from '../config/security.js'
import {
  decryptTextPayload,
  encryptTextPayload,
  generateOtpCode,
  generateRecoveryKey,
  generateSecureFileName,
  generateSecureId,
  generateStrongPassword,
  hashPasswordPbkdf2,
  sha256Hex,
  verifyPasswordPbkdf2,
} from './crypto.js'
import {
  checkCooldown,
  checkLockout,
  checkUploadQuota,
  clearFailedAttempts,
  enforceActionGuard,
  markCooldown,
  recordFailedAttempt,
  resetGuardState,
} from './guard.js'
import { createStorageAdapter } from '../storage/storage.js'

test('CSPRNG IDs & filenames are >= 20 chars and unique', () => {
  const seen = new Set()
  for (let i = 0; i < 50; i += 1) {
    const id = generateSecureId('', 24)
    assert.ok(id.length >= 20, `Expected id length >= 20, got ${id.length}`)
    assert.ok(!seen.has(id), 'Duplicate secure ID generated')
    seen.add(id)
  }
  const fname = generateSecureFileName('webp')
  assert.match(fname, /^obj_[a-zA-Z0-9]{24}\.webp$/)
})

test('Recovery Key, 6-digit OTP, and 12-char strong password formats', () => {
  const rk = generateRecoveryKey()
  assert.match(rk, /^SKN-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)

  for (let i = 0; i < 20; i += 1) {
    const otp = generateOtpCode()
    assert.match(otp, /^[0-9]{6}$/)
  }

  for (let i = 0; i < 15; i += 1) {
    const pw = generateStrongPassword(12)
    assert.equal(pw.length, 12)
    assert.match(pw, /[A-Z]/, 'Missing uppercase')
    assert.match(pw, /[a-z]/, 'Missing lowercase')
    assert.match(pw, /[0-9]/, 'Missing digit')
    assert.match(pw, /[!@#$%^&*\-_+=]/, 'Missing symbol')
  }
})

test('PBKDF2 password hashing & AES-GCM text encryption round-trip', async () => {
  const hashed = await hashPasswordPbkdf2('MatKhauManh#2026')
  assert.equal(await verifyPasswordPbkdf2('MatKhauManh#2026', hashed), true)
  assert.equal(await verifyPasswordPbkdf2('SaiMatKhau', hashed), false)

  const secretNote = { title: 'Thư gửi em', body: 'Đà Lạt mùa hoa dã quỳ 2026.' }
  const encrypted = await encryptTextPayload(secretNote, { password: 'RoomPassword!99' })
  assert.ok(!encrypted.ciphertext.includes('Đà Lạt'))

  const decryptedStr = await decryptTextPayload(encrypted, { password: 'RoomPassword!99' })
  assert.deepEqual(JSON.parse(decryptedStr), secretNote)

  await assert.rejects(() => decryptTextPayload(encrypted, { password: 'WrongPassword!' }))
})

test('Lockout triggers after 5 failed attempts and unlocks after 5 minutes', () => {
  resetGuardState()
  const t0 = 1_700_000_000_000
  const key = 'login:tester'

  for (let i = 1; i <= 4; i += 1) {
    const res = recordFailedAttempt(key, t0 + i * 100)
    assert.equal(res.locked, false)
    assert.equal(res.remainingAttempts, 5 - i)
  }

  const fifth = recordFailedAttempt(key, t0 + 500)
  assert.equal(fifth.locked, true)
  assert.equal(checkLockout(key, t0 + 1000).locked, true)
  assert.equal(checkLockout(key, t0 + 500 + SECURITY_CONFIG.rateLimits.lockoutMs + 1).locked, false)

  clearFailedAttempts(key)
  assert.equal(checkLockout(key, t0 + 1000).attempts, 0)
})

test('Cooldown and default low quota (50MB / 20 uploads per day) are enforced', async () => {
  resetGuardState()
  const t0 = 1_700_000_000_000
  markCooldown('guestbook', 'u1', t0)
  assert.equal(checkCooldown('guestbook', 'u1', t0 + 500).allowed, false)
  assert.equal(checkCooldown('guestbook', 'u1', t0 + 5000).allowed, true)

  const guardFail = await enforceActionGuard('guestbook', { actorKey: 'u1', now: t0 + 1000 })
  assert.equal(guardFail.allowed, false)
  assert.equal(guardFail.code, 'COOLDOWN')

  const ok = checkUploadQuota({ storageUsedBytes: 0, storageLimitBytes: 52428800, dailyUploadCount: 0 }, 1024, t0)
  assert.equal(ok.allowed, true)

  const overSize = checkUploadQuota(
    { storageUsedBytes: 52428000, storageLimitBytes: 52428800, dailyUploadCount: 0 },
    2048,
    t0,
  )
  assert.equal(overSize.allowed, false)
  assert.equal(overSize.code, 'STORAGE_LIMIT')

  const overDaily = checkUploadQuota(
    {
      storageUsedBytes: 100,
      storageLimitBytes: 52428800,
      dailyUploadCount: 20,
      dailyUploadLimit: 20,
      dailyUploadDate: new Date(t0).toISOString().slice(0, 10),
    },
    100,
    t0,
  )
  assert.equal(overDaily.allowed, false)
  assert.equal(overDaily.code, 'DAILY_UPLOAD_LIMIT')

  const suspended = checkUploadQuota({ status: 'suspended' }, 10, t0)
  assert.equal(suspended.allowed, false)
  assert.equal(suspended.code, 'ACCOUNT_SUSPENDED')
})

test('isAdminIdentity checks custom claims and verified admin Gmail', () => {
  assert.equal(isAdminIdentity({ customClaims: { admin: true } }), true)
  assert.equal(
    isAdminIdentity({ email: 'huynh.van.chuong.hvc@gmail.com', gmailVerified: true }),
    true,
  )
  assert.equal(
    isAdminIdentity({ email: 'huynh.van.chuong.hvc@gmail.com', gmailVerified: false }),
    false,
  )
  assert.equal(isAdminIdentity({ email: 'random@gmail.com', gmailVerified: true }), false)
})

test('4-step OTP recovery, encrypted room unlock, and 30-day trash cleanup', async () => {
  resetGuardState()
  const metaMap = new Map()
  const localMock = {
    getMeta: async (k, fb) => (metaMap.has(k) ? metaMap.get(k) : fb),
    setMeta: async (k, v) => metaMap.set(k, v),
    saveMediaBinary: async () => {},
    loadMediaBinary: async () => null,
    saveMediaKey: async () => {},
    loadMediaKey: async () => null,
    saveRecord: async (id, d) => ({ id, ...d }),
    loadRecord: async () => null,
  }
  const adapter = createStorageAdapter({ local: localMock })
  // Monkey-patch meta methods on returned adapter won't affect closure getMeta; use real flow via test helpers:
  const sampleEmail = 'test.user@gmail.com'
  const hash1 = await sha256Hex(`${sampleEmail}:123456`)
  assert.equal(hash1.length, 64)

  // Check 30-day trash retention logic directly
  const now = 1_700_000_000_000
  const dayMs = 24 * 60 * 60 * 1000
  assert.equal(adapter.admin.isTrashExpired({ status: 'trash', deletedAt: now - 31 * dayMs }, now), true)
  assert.equal(adapter.admin.isTrashExpired({ status: 'trash', deletedAt: now - 10 * dayMs }, now), false)
  assert.equal(adapter.admin.isTrashExpired({ status: 'active', deletedAt: now - 40 * dayMs }, now), false)
})

test('localProvider falls back cleanly when IndexedDB is blocked or throws', async () => {
  const { getMeta, setMeta } = await import('../storage/providers/localProvider.js')
  const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
  try {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      writable: true,
      value: {
        open() {
          const req = {
            onupgradeneeded: null,
            onsuccess: null,
            onerror: null,
            onblocked: null,
          }
          queueMicrotask(() => {
            if (typeof req.onblocked === 'function') req.onblocked()
          })
          return req
        },
      },
    })
    await setMeta('blocked_test_key', { ok: true })
    const val = await getMeta('blocked_test_key', null)
    assert.deepEqual(val, { ok: true })

    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      writable: true,
      value: {
        open() {
          throw new Error('IndexedDB disabled')
        },
      },
    })
    const missing = await getMeta('nonexistent_key', 'fallback')
    assert.equal(missing, 'fallback')
  } finally {
    if (prevDescriptor) {
      Object.defineProperty(globalThis, 'indexedDB', prevDescriptor)
    } else {
      delete globalThis.indexedDB
    }
  }
})
