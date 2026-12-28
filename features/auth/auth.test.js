import test from 'node:test'
import assert from 'node:assert/strict'
import { isGmailSecuritySatisfied, validateAccountInput } from './auth.js'

test('validateAccountInput enforces username, password, and optional gmail format', () => {
  assert.ok(validateAccountInput({ mode: 'register', displayName: '', username: 'minh', password: 'secret', gmail: '' }))
  assert.ok(validateAccountInput({ mode: 'register', displayName: 'Minh', username: 'ab', password: 'secret', gmail: '' }))
  assert.ok(validateAccountInput({ mode: 'register', displayName: 'Minh', username: 'minh26', password: '123', gmail: '' }))
  assert.ok(
    validateAccountInput({
      mode: 'register',
      displayName: 'Minh',
      username: 'minh26',
      password: 'password123',
      gmail: 'minh@yahoo.com',
    }),
  )
  assert.equal(
    validateAccountInput({
      mode: 'register',
      displayName: 'Minh',
      username: 'minh26',
      password: 'password123',
      gmail: 'minh@gmail.com',
    }),
    '',
  )
})

test('isGmailSecuritySatisfied requires verified gmail address', () => {
  assert.equal(isGmailSecuritySatisfied(null), false)
  assert.equal(isGmailSecuritySatisfied({ linkedGmail: '', gmailVerified: false }), false)
  assert.equal(isGmailSecuritySatisfied({ linkedGmail: 'user@gmail.com', gmailVerified: false }), false)
  assert.equal(isGmailSecuritySatisfied({ linkedGmail: 'user@outlook.com', gmailVerified: true }), false)
  assert.equal(isGmailSecuritySatisfied({ linkedGmail: 'user@gmail.com', gmailVerified: true }), true)
})

function createMemorySessionStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  }
}

test('Hybrid Google auth prefers popup and falls back to redirect only when blocked outside iframe', async () => {
  const {
    consumePendingGoogleAuth,
    executeGoogleSignInHybrid,
    isTopLevelWindow,
    savePendingGoogleAuth,
    shouldFallbackToRedirect,
  } = await import('../../storage/providers/firebaseProvider.js')

  const topWin = { location: { hash: '#studio' } }
  topWin.self = topWin
  topWin.top = topWin

  const iframeWin = { self: {}, top: {}, location: { hash: '#work' } }
  const crossOriginWin = {
    self: {},
    get top() {
      throw new Error('Blocked cross-origin access')
    },
  }

  assert.equal(isTopLevelWindow(topWin), true)
  assert.equal(isTopLevelWindow(iframeWin), false)
  assert.equal(isTopLevelWindow(crossOriginWin), false)

  assert.equal(shouldFallbackToRedirect({ code: 'auth/popup-blocked' }, topWin), true)
  assert.equal(shouldFallbackToRedirect({ code: 'auth/operation-not-supported-in-this-environment' }, topWin), true)
  assert.equal(shouldFallbackToRedirect({ code: 'auth/popup-closed-by-user' }, topWin), false)
  assert.equal(shouldFallbackToRedirect({ code: 'auth/popup-blocked' }, iframeWin), false)

  // 1. Pending state round-trip, one-shot consume, hash sanitization & TTL expiry
  const mem = createMemorySessionStorage()
  savePendingGoogleAuth({ action: 'login', termsVersion: '2026-1', returnHash: 'https://evil.example' }, mem)
  const first = consumePendingGoogleAuth(mem)
  assert.equal(first.action, 'login')
  assert.equal(first.termsVersion, '2026-1')
  assert.equal(first.returnHash, '')
  assert.equal(consumePendingGoogleAuth(mem), null)

  savePendingGoogleAuth({ action: 'link', returnHash: '#circle' }, mem)
  const expired = consumePendingGoogleAuth(mem, Date.now() + 11 * 60 * 1000)
  assert.equal(expired, null)

  // 2. Popup succeeds directly -> never calls redirect
  let redirectCalls = 0
  const okRes = await executeGoogleSignInHybrid({
    auth: {},
    googleProvider: {},
    win: topWin,
    sessionStore: mem,
    authMod: {
      signInWithPopup: async () => ({ user: { uid: 'u-popup' } }),
      signInWithRedirect: async () => {
        redirectCalls += 1
      },
    },
  })
  assert.deepEqual(okRes, { user: { uid: 'u-popup' }, redirected: false })
  assert.equal(redirectCalls, 0)

  // 3. Popup blocked in top-level window -> saves state & falls back to redirect
  const fbRes = await executeGoogleSignInHybrid({
    auth: {},
    googleProvider: {},
    win: topWin,
    sessionStore: mem,
    pendingMeta: { termsVersion: '2026-1', returnHash: '#case/abc' },
    authMod: {
      signInWithPopup: async () => {
        const err = new Error('blocked')
        err.code = 'auth/popup-blocked'
        throw err
      },
      signInWithRedirect: async () => {
        redirectCalls += 1
      },
    },
  })
  assert.deepEqual(fbRes, { user: null, redirected: true })
  assert.equal(redirectCalls, 1)
  const pendingAfterFallback = consumePendingGoogleAuth(mem)
  assert.equal(pendingAfterFallback.action, 'login')
  assert.equal(pendingAfterFallback.returnHash, '#case/abc')

  // 4. Popup blocked inside iframe -> throws without redirecting
  await assert.rejects(
    () =>
      executeGoogleSignInHybrid({
        auth: {},
        googleProvider: {},
        win: iframeWin,
        sessionStore: mem,
        authMod: {
          signInWithPopup: async () => {
            const err = new Error('blocked')
            err.code = 'auth/popup-blocked'
            throw err
          },
          signInWithRedirect: async () => {
            redirectCalls += 1
          },
        },
      }),
    (err) => err?.code === 'auth/popup-blocked',
  )
  assert.equal(redirectCalls, 1)

  // 5. User closes popup -> never falls back to redirect
  await assert.rejects(
    () =>
      executeGoogleSignInHybrid({
        auth: {},
        googleProvider: {},
        win: topWin,
        sessionStore: mem,
        authMod: {
          signInWithPopup: async () => {
            const err = new Error('closed')
            err.code = 'auth/popup-closed-by-user'
            throw err
          },
          signInWithRedirect: async () => {
            redirectCalls += 1
          },
        },
      }),
    (err) => err?.code === 'auth/popup-closed-by-user',
  )
  assert.equal(redirectCalls, 1)

  // 6. Link mode falls back to linkWithRedirect when popup is blocked in top-level window
  let linkRedirectCalls = 0
  const linkRes = await executeGoogleSignInHybrid({
    auth: {},
    googleProvider: {},
    mode: 'link',
    currentUser: { uid: 'u-existing' },
    win: topWin,
    sessionStore: mem,
    pendingMeta: { username: 'minh26', returnHash: '#circle' },
    authMod: {
      linkWithPopup: async () => {
        const err = new Error('blocked')
        err.code = 'auth/popup-blocked'
        throw err
      },
      linkWithRedirect: async () => {
        linkRedirectCalls += 1
      },
    },
  })
  assert.deepEqual(linkRes, { user: null, redirected: true })
  assert.equal(linkRedirectCalls, 1)
  const pendingLink = consumePendingGoogleAuth(mem)
  assert.equal(pendingLink.action, 'link')
  assert.equal(pendingLink.username, 'minh26')
})

