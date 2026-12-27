// Provider xác thực & cơ sở dữ liệu Firebase (Auth + Firestore).
// Toàn bộ thao tác Firestore đi qua handleFirestoreError và tuân thủ firestore.rules.

import { getFirebaseClient, handleFirestoreError, OperationType } from '../../config/firebase.js'
import { SECURITY_CONFIG } from '../../config/security.js'
import { generateSecureId } from '../../core/crypto.js'
import { getTodayKey } from '../../core/guard.js'

const EMAIL_DOMAIN_INTERNAL = 'taikhoan.sokyniem.local'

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

export function createFirebaseProvider() {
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
      const { auth } = await getFirebaseClient()
      return auth.currentUser || null
    },

    async getIdToken(forceRefresh = false) {
      const { auth } = await getFirebaseClient()
      const user = auth.currentUser
      if (!user || typeof user.getIdToken !== 'function') {
        throw new Error('Bạn cần đăng nhập bằng tài khoản Firebase để tải lên hoặc xóa tệp trên Cloudflare R2.')
      }
      return user.getIdToken(Boolean(forceRefresh))
    },

    async signInWithGoogle() {
      const { auth, authMod, googleProvider } = await getFirebaseClient()
      const cred = await authMod.signInWithPopup(auth, googleProvider)
      return cred.user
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

    async linkGoogleAccount() {
      const { auth, authMod, googleProvider } = await getFirebaseClient()
      const user = auth.currentUser
      if (!user) throw new Error('Bạn cần đăng nhập trước khi liên kết Gmail.')
      const cred = await authMod.linkWithPopup(user, googleProvider)
      return cred.user
    },

    async signOut() {
      const { auth, authMod } = await getFirebaseClient()
      return authMod.signOut(auth)
    },

    async getUserProfile(uid) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const path = `users/${uid}`
      try {
        const snap = await fsMod.getDoc(fsMod.doc(db, 'users', uid))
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
      try {
        const ref = fsMod.doc(db, 'users', uid)
        const snap = await fsMod.getDoc(ref)
        const cleanDisplay = String(profile.displayName || 'Thành viên').trim().slice(0, 60)
        const cleanCode = String(profile.code || cleanDisplay.charAt(0) || 'T')
          .trim()
          .toUpperCase()
          .slice(0, 2)
        const cleanUsername = normalizeUsername(profile.username || uid.slice(0, 12)) || uid.slice(0, 12)
        const accent = /^#[0-9a-fA-F]{6}$/.test(profile.accent || '') ? profile.accent : '#ff5b36'
        const linkedGmail = normalizeEmail(profile.linkedGmail || '')
        const gmailVerified = Boolean(auth.currentUser?.emailVerified && profile.gmailVerified)

        if (!snap.exists()) {
          const docData = {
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
            createdAt: now,
            updatedAt: now,
          }
          await fsMod.setDoc(ref, docData)
          return { ...docData, createdAt: Date.now(), updatedAt: Date.now() }
        }

        const patch = {
          displayName: cleanDisplay,
          code: cleanCode,
          role: String(profile.role || snap.data().role || 'Chủ trang').trim().slice(0, 40),
          accent,
          linkedGmail: linkedGmail || snap.data().linkedGmail || '',
          gmailVerified: Boolean(gmailVerified || (snap.data().gmailVerified && auth.currentUser?.emailVerified)),
          authProvider: ['google', 'password', 'local'].includes(profile.authProvider)
            ? profile.authProvider
            : snap.data().authProvider || 'google',
          updatedAt: now,
        }
        await fsMod.updateDoc(ref, patch)
        return { ...snap.data(), ...patch, updatedAt: Date.now() }
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.WRITE, path)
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

    async saveMediaKey({ id, provider, path, keyBase64, iv, mimeType, allowedUids = [] }) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const uid = auth.currentUser?.uid
      if (!uid) throw new Error('Cần đăng nhập để lưu khóa giải mã.')
      const keyId = String(id || generateSecureId('mk', 24))
      const docPath = `mediaKeys/${keyId}`
      try {
        const ref = fsMod.doc(db, 'mediaKeys', keyId)
        const now = fsMod.serverTimestamp()
        await fsMod.setDoc(ref, {
          ownerId: uid,
          provider: ['r2', 'local'].includes(provider) ? provider : 'local',
          path: String(path || '').slice(0, 512),
          keyBase64: String(keyBase64 || '').slice(0, 128),
          iv: String(iv || '').slice(0, 64),
          mimeType: String(mimeType || 'application/octet-stream').slice(0, 80),
          allowedUids: Array.isArray(allowedUids) ? allowedUids.slice(0, 50) : [],
          createdAt: now,
          updatedAt: now,
        })
        return keyId
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.CREATE, docPath)
      }
    },

    async loadMediaKey(keyId) {
      const { auth, db, fsMod } = await getFirebaseClient()
      if (!keyId) return null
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

    async sendPasswordResetEmail(email) {
      const { auth, authMod } = await getFirebaseClient()
      const cleanEmail = normalizeEmail(email)
      if (!cleanEmail) throw new Error('Vui lòng nhập địa chỉ Gmail hợp lệ.')
      if (typeof authMod.sendPasswordResetEmail !== 'function') {
        throw new Error('Nhà cung cấp xác thực chưa hỗ trợ gửi email đặt lại mật khẩu.')
      }
      await authMod.sendPasswordResetEmail(auth, cleanEmail)
      return { ok: true, email: cleanEmail }
    },

    async getAdminQuota(uid) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const targetUid = String(uid || auth.currentUser?.uid || '').trim()
      if (!targetUid) return null
      const docPath = `admin_quotas/${targetUid}`
      try {
        const snap = await fsMod.getDoc(fsMod.doc(db, 'admin_quotas', targetUid))
        return snap.exists() ? { uid: snap.id, ...snap.data() } : null
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.GET, docPath)
      }
    },

    async ensureAdminQuota(userMeta = {}) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const uid = String(userMeta.uid || auth.currentUser?.uid || '').trim()
      if (!uid) return null
      const docPath = `admin_quotas/${uid}`
      try {
        const ref = fsMod.doc(db, 'admin_quotas', uid)
        const snap = await fsMod.getDoc(ref)
        if (snap.exists()) {
          return { uid: snap.id, ...snap.data() }
        }
        const now = fsMod.serverTimestamp()
        const quotaDoc = {
          uid,
          username: normalizeUsername(userMeta.username || uid.slice(0, 12)) || uid.slice(0, 12),
          email: normalizeEmail(userMeta.email || userMeta.linkedGmail || auth.currentUser?.email || ''),
          storageUsedBytes: 0,
          storageLimitBytes: SECURITY_CONFIG.quotas.defaultStorageLimitBytes,
          dailyUploadCount: 0,
          dailyUploadLimit: SECURITY_CONFIG.quotas.defaultDailyUploadLimit,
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
        return {
          ...quotaDoc,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          lastActiveAt: Date.now(),
        }
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.WRITE, docPath)
      }
    },

    async listAdminQuotas() {
      const { auth, db, fsMod } = await getFirebaseClient()
      try {
        const q = fsMod.query(fsMod.collection(db, 'admin_quotas'), fsMod.limit(200))
        const snap = await fsMod.getDocs(q)
        return snap.docs.map((d) => ({ uid: d.id, ...d.data() }))
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.LIST, 'admin_quotas')
      }
    },

    async updateAdminQuota(uid, patch = {}, { asAdmin = false } = {}) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const targetUid = String(uid || '').trim()
      if (!targetUid) throw new Error('Thiếu mã tài khoản cần cập nhật hạn mức.')
      const docPath = `admin_quotas/${targetUid}`
      const allowedKeys = asAdmin
        ? ['storageLimitBytes', 'dailyUploadLimit', 'allowedModes', 'status', 'deletedAt']
        : ['storageUsedBytes', 'dailyUploadCount', 'dailyUploadDate', 'trafficViews', 'username', 'email']
      const cleanPatch = {}
      for (const key of allowedKeys) {
        if (key in patch && patch[key] !== undefined) {
          cleanPatch[key] = patch[key]
        }
      }
      if (!asAdmin && patch.touchLastActive !== false) {
        cleanPatch.lastActiveAt = fsMod.serverTimestamp()
      }
      cleanPatch.updatedAt = fsMod.serverTimestamp()
      try {
        const ref = fsMod.doc(db, 'admin_quotas', targetUid)
        await fsMod.updateDoc(ref, cleanPatch)
        return { uid: targetUid, ...cleanPatch }
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.UPDATE, docPath)
      }
    },

    async incrementTrafficViews(uid) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const targetUid = String(uid || auth.currentUser?.uid || '').trim()
      if (!targetUid) return null
      const docPath = `admin_quotas/${targetUid}`
      try {
        const ref = fsMod.doc(db, 'admin_quotas', targetUid)
        const snap = await fsMod.getDoc(ref)
        if (!snap.exists()) return null
        const current = Number(snap.data().trafficViews || 0)
        await fsMod.updateDoc(ref, {
          trafficViews: current + 1,
          lastActiveAt: fsMod.serverTimestamp(),
          updatedAt: fsMod.serverTimestamp(),
        })
        return current + 1
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.UPDATE, docPath)
      }
    },

    async savePrivateAlbum(albumId, encryptedEnvelope = {}) {
      const { auth, db, fsMod } = await getFirebaseClient()
      const uid = auth.currentUser?.uid
      if (!uid) throw new Error('Cần đăng nhập để lưu album riêng tư mã hóa.')
      const id = String(albumId || generateSecureId('prv', 24)).replace(/[^a-zA-Z0-9_\-]/g, '_')
      const docPath = `private_albums/${id}`
      try {
        const ref = fsMod.doc(db, 'private_albums', id)
        const snap = await fsMod.getDoc(ref)
        const now = fsMod.serverTimestamp()
        const payload = {
          ciphertext: String(encryptedEnvelope.ciphertext || ''),
          iv: String(encryptedEnvelope.iv || ''),
          salt: String(encryptedEnvelope.salt || ''),
          recoveryWrappedKey: encryptedEnvelope.recoveryWrappedKey || {},
          mediaRefs: Array.isArray(encryptedEnvelope.mediaRefs)
            ? encryptedEnvelope.mediaRefs.slice(0, 100)
            : [],
          status: encryptedEnvelope.status === 'trash' ? 'trash' : 'active',
          deletedAt: encryptedEnvelope.deletedAt ?? null,
          updatedAt: now,
        }
        if (!snap.exists()) {
          await fsMod.setDoc(ref, {
            id,
            ownerId: uid,
            ...payload,
            createdAt: now,
          })
        } else {
          await fsMod.updateDoc(ref, payload)
        }
        return { id, ownerId: uid, ...payload }
      } catch (err) {
        handleFirestoreError(auth, err, OperationType.WRITE, docPath)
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
  }
}
