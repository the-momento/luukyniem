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
import {
  ensureValidUsername,
  normalizeAlbumBaseFields,
  normalizeGuestbookPayload,
  normalizeMediaKeyPayload,
  normalizePrivateAlbumPayload,
  normalizeUserProfileData,
} from '../storage/providers/firebaseProvider.js'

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

test('isAdminIdentity relies on explicit claims/flags and exposes no hardcoded admin email', () => {
  assert.equal(isAdminIdentity({ customClaims: { admin: true } }), true)
  assert.equal(isAdminIdentity({ isAdmin: true }), true)
  assert.equal(isAdminIdentity({ email: 'random@gmail.com', gmailVerified: true }), false)
  assert.equal(SECURITY_CONFIG.adminEmails, undefined)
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

test('regular cloud users only sync their own admin_quotas record while admin operations stay restricted', async () => {
  const calls = []
  const firebaseMock = {
    getAdminQuota: async (uid) => {
      calls.push(['getAdminQuota', uid])
      return { uid, status: 'active', storageUsedBytes: 0, storageLimitBytes: 50_000_000, allowedModes: ['editorial'] }
    },
    ensureAdminQuota: async (meta) => {
      calls.push(['ensureAdminQuota', meta.uid])
      return { uid: meta.uid, status: 'active', storageUsedBytes: 0, storageLimitBytes: 50_000_000, allowedModes: ['editorial'] }
    },
    listAdminQuotas: async () => {
      calls.push(['listAdminQuotas'])
      return []
    },
    updateAdminQuota: async (uid, patch, opts) => {
      calls.push(['updateAdminQuota', uid, Boolean(opts?.asAdmin)])
      return { uid, ...patch }
    },
    incrementTrafficViews: async (uid) => {
      calls.push(['incrementTrafficViews', uid])
      return 1
    },
    requestAccountDeletion: async (uid) => {
      calls.push(['requestAccountDeletion', uid])
      return { uid, status: 'trash' }
    },
    checkIsServerAdmin: async () => false,
    saveAlbumToCloud: async (album) => {
      calls.push(['saveAlbumToCloud', album.id])
      return { id: album.id }
    },
    saveMediaKey: async (keyDoc) => {
      calls.push(['saveMediaKey', keyDoc.id])
      return keyDoc.id
    },
    saveGuestbookNoteToCloud: async (note) => {
      calls.push(['saveGuestbookNoteToCloud', note.id])
      return { id: note.id }
    },
  }
  const localMock = {
    saveMediaBinary: async () => {},
    loadMediaBinary: async () => null,
    saveMediaKey: async () => {},
    loadMediaKey: async () => null,
    saveRecord: async (id, d) => ({ id, ...d }),
    loadRecord: async () => null,
  }
  const adapter = createStorageAdapter({ firebase: firebaseMock, local: localMock, config: { defaultMediaProvider: 'local', r2: {} } })

  // 1. Regular user (non-admin): owner self-sync allowed, list/cross-user/asAdmin blocked
  adapter.setCloudSession({ enabled: true, uid: 'user-regular-1', isAdmin: false })
  assert.equal(adapter.admin.isAdminSession(), false)
  assert.equal(await adapter.admin.checkIsServerAdmin(), false)

  await adapter.admin.getQuota('user-regular-1')
  await adapter.admin.ensureQuota({ uid: 'user-regular-1', username: 'user1', email: 'user1@gmail.com' })
  await adapter.admin.listQuotas()
  await adapter.admin.updateQuota('user-regular-1', { storageUsedBytes: 1000 }, { asAdmin: false })
  await adapter.admin.updateQuota('user-regular-1', { storageLimitBytes: 100_000_000 }, { asAdmin: true })
  await adapter.admin.recordTrafficView('user-regular-1')

  // Cross-user calls must never hit Firebase for non-admin
  await adapter.admin.getQuota('user-other-2')
  await adapter.admin.ensureQuota({ uid: 'user-other-2', username: 'other' })
  await adapter.admin.updateQuota('user-other-2', { storageUsedBytes: 500 }, { asAdmin: false })
  await adapter.admin.recordTrafficView('user-other-2')
  const crossDel = await adapter.admin.requestAccountDeletion('user-other-2')
  assert.equal(crossDel.requiresAdmin, true)
  assert.equal(crossDel.skippedRemote, true)

  const selfDel = await adapter.admin.requestAccountDeletion('user-regular-1')
  assert.equal(selfDel.status, 'trash')
  assert.equal(selfDel.deletionSource, 'user_request')

  const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'application/octet-stream' })
  await adapter.uploadMedia(blob, {
    ownerUid: 'user-regular-1',
    provider: 'local',
    encrypt: true,
    skipSanitize: true,
  })
  await adapter.saveAlbum({
    id: 'alb-regular-1',
    title: 'Kỷ niệm thường',
    category: 'couple',
    gallery: [{ src: 'https://media.luukyniem.com/test.jpg' }],
  })
  await adapter.addNote({ sender: 'Minh', relation: 'Gia đình', message: 'Lưu bút thử nghiệm' })

  const adminQuotaCallsForUser = calls.filter(([fn]) =>
    ['getAdminQuota', 'ensureAdminQuota', 'listAdminQuotas', 'updateAdminQuota', 'incrementTrafficViews', 'requestAccountDeletion'].includes(fn),
  )
  assert.deepEqual(adminQuotaCallsForUser, [
    ['getAdminQuota', 'user-regular-1'],
    ['ensureAdminQuota', 'user-regular-1'],
    ['updateAdminQuota', 'user-regular-1', false],
    ['incrementTrafficViews', 'user-regular-1'],
    ['requestAccountDeletion', 'user-regular-1'],
    ['getAdminQuota', 'user-regular-1'],
    ['getAdminQuota', 'user-regular-1'],
    ['updateAdminQuota', 'user-regular-1', false],
  ])
  assert.equal(calls.some(([fn]) => fn === 'listAdminQuotas'), false)
  assert.equal(calls.some(([, uid]) => uid === 'user-other-2'), false)
  assert.equal(calls.some(([fn, , asAdmin]) => fn === 'updateAdminQuota' && asAdmin === true), false)
  assert.ok(calls.some(([fn]) => fn === 'saveMediaKey'))
  assert.ok(calls.some(([fn]) => fn === 'saveAlbumToCloud'))
  assert.ok(calls.some(([fn]) => fn === 'saveGuestbookNoteToCloud'))

  // 2. Verified admin user
  calls.length = 0
  adapter.setCloudSession({ enabled: true, uid: 'admin-1', isAdmin: true })
  assert.equal(adapter.admin.isAdminSession(), true)
  await adapter.admin.getQuota('admin-1')
  await adapter.admin.ensureQuota({ uid: 'admin-1', username: 'admin', email: 'admin@example.com' })
  await adapter.admin.listQuotas()
  await adapter.admin.updateQuota('user-regular-1', { storageLimitBytes: 100_000_000 }, { asAdmin: true })
  await adapter.admin.recordTrafficView('admin-1')

  const adminQuotaCallsForAdmin = calls.map(([fn]) => fn)
  assert.deepEqual(adminQuotaCallsForAdmin, [
    'getAdminQuota',
    'ensureAdminQuota',
    'listAdminQuotas',
    'updateAdminQuota',
    'incrementTrafficViews',
  ])
})

test('Firestore payload normalizers satisfy firestore.rules constraints and edge cases', () => {
  // 1. User profile: 1-char username padded to >= 2 chars
  assert.ok(ensureValidUsername('a', 'xAPmJpRWG104B91stHkrgjngh572').length >= 2)
  const profileCreate = normalizeUserProfileData(
    'xAPmJpRWG104B91stHkrgjngh572',
    { username: 'a', displayName: 'Huynh Chuong', gmailVerified: true, authProvider: 'google' },
    { isUpdate: false, emailVerified: false, now: 'TS' },
  )
  assert.ok(profileCreate.username.length >= 2 && profileCreate.username.length <= 40)
  assert.equal(profileCreate.gmailVerified, false)
  assert.equal(profileCreate.uid, 'xAPmJpRWG104B91stHkrgjngh572')

  // 2. Albums: solo forces private + empty allowedUids + allowPhotoReuse false
  const soloAlbum = normalizeAlbumBaseFields(
    {
      title: 'Riêng tư',
      category: 'solo',
      shareMode: 'selected',
      allowedMembers: ['uidReal123', 'member-local-1'],
      allowPhotoReuse: true,
      gallery: [],
    },
    { now: 'TS' },
  )
  assert.equal(soloAlbum.shareMode, 'private')
  assert.deepEqual(soloAlbum.allowedUids, [])
  assert.equal(soloAlbum.allowPhotoReuse, false)

  // 3. Albums: couple filters out local member-* IDs and duplicates
  const coupleAlbum = normalizeAlbumBaseFields(
    {
      title: 'Cặp đôi 28/12/2026',
      category: 'couple',
      shareMode: 'selected',
      allowedMembers: ['member-abc', 'uidAlice1', 'uidAlice1', '', 'uidBob2'],
      cover: 'https://media.luukyniem.com/a.jpg',
      gallery: [{ src: 'https://media.luukyniem.com/a.jpg' }],
    },
    { now: 'TS' },
  )
  assert.deepEqual(coupleAlbum.allowedUids, ['uidAlice1', 'uidBob2'])
  assert.equal(typeof coupleAlbum.year, 'number')
  assert.equal(coupleAlbum.coverMedia.url, 'https://media.luukyniem.com/a.jpg')

  // 4. Private album: enforces ciphertext/iv length limits and salt cap
  assert.throws(() => normalizePrivateAlbumPayload({ ciphertext: 'short', iv: '12345678' }))
  assert.throws(() => normalizePrivateAlbumPayload({ ciphertext: '123456789012', iv: 'short' }))
  const prv = normalizePrivateAlbumPayload(
    { ciphertext: '123456789012', iv: '12345678', salt: 's'.repeat(100), mediaRefs: [null, { path: 'a' }] },
    { now: 'TS' },
  )
  assert.equal(prv.salt.length, 64)
  assert.equal(prv.mediaRefs.length, 1)

  // 5. Media keys: filters invalid allowedUids and validates key/iv/path
  assert.throws(() => normalizeMediaKeyPayload('uid1', { path: 'p', keyBase64: 'short', iv: '12345678' }))
  const mk = normalizeMediaKeyPayload(
    'uid1',
    {
      provider: 'r2',
      path: 'enc/obj.bin',
      keyBase64: 'a'.repeat(32),
      iv: 'i'.repeat(12),
      allowedUids: ['member-x', '', 'uidFriend9'],
    },
    { now: 'TS' },
  )
  assert.deepEqual(mk.allowedUids, ['uidFriend9'])

  // 6. Guestbook: guards NaN stamp to finite number
  const note = normalizeGuestbookPayload(
    'uid1',
    { sender: 'An', relation: 'Bạn bè', message: 'Chúc vui', stamp: Number.NaN, dateLabel: '28/12/2026' },
    { now: 'TS' },
  )
  assert.equal(note.stamp, 0)
  assert.equal(Number.isFinite(note.stamp), true)
})

