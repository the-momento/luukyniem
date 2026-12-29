import test from 'node:test'
import assert from 'node:assert/strict'
import { createMediaRecord, isMediaRecord } from './mediaRecord.js'
import { createStorageAdapter } from './storage.js'
import { createR2Provider } from './providers/r2Provider.js'

test('createMediaRecord tags r2/local provider, preserves url, and strips iv/keyId when public', () => {
  const rec = createMediaRecord({
    provider: 'r2',
    path: '2026/dalat.webp',
    url: 'https://media.luukyniem.com/2026/dalat.webp',
    isEncrypted: false,
    iv: 'should-be-cleared',
    mimeType: 'image/webp',
  })
  assert.equal(rec.provider, 'r2')
  assert.equal(rec.path, '2026/dalat.webp')
  assert.equal(rec.url, 'https://media.luukyniem.com/2026/dalat.webp')
  assert.equal(rec.isEncrypted, false)
  assert.equal(rec.iv, '')
  assert.equal(isMediaRecord(rec), true)
})

test('createMediaRecord rejects removed cloudinary provider', () => {
  const rec = createMediaRecord({
    provider: 'cloudinary',
    path: 'old/photo.jpg',
    url: 'https://res.cloudinary.com/demo/image/upload/old/photo.jpg',
  })
  assert.equal(rec.provider, 'local')
  assert.equal(rec.url, undefined)
})

test('storage adapter encrypts and decrypts private media locally with AES-GCM', async () => {
  const adapter = createStorageAdapter()
  const payload = new Blob(['Bí mật gia đình'], { type: 'text/plain' })

  const record = await adapter.uploadMedia(payload, {
    visibility: 'encrypted',
    provider: 'local',
    mimeType: 'text/plain',
  })

  assert.equal(record.provider, 'local')
  assert.equal(record.isEncrypted, true)
  assert.ok(record.iv.length > 0)
  assert.ok(record.keyId.length > 0)

  const url = await adapter.getMediaUrl(record)
  assert.ok(url.startsWith('blob:'))
  const fetched = await fetch(url).then((r) => r.text())
  assert.equal(fetched, 'Bí mật gia đình')
})

test('r2Provider uploads via POST FormData and deletes via DELETE JSON with Firebase Bearer token', async () => {
  const calls = []
  const origFetch = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, init })
    if (init.method === 'POST') {
      return new Response(
        JSON.stringify({
          success: true,
          url: 'https://media.luukyniem.com/uploads/abc123.webp',
          key: 'uploads/abc123.webp',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    if (init.method === 'DELETE') {
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    return new Response('not found', { status: 404 })
  }

  try {
    const r2 = createR2Provider({
      publicBaseUrl: 'https://media.luukyniem.com',
      uploadEndpoint: 'https://luukyniem-r2.the-momento.workers.dev',
      deleteEndpoint: 'https://luukyniem-r2.the-momento.workers.dev',
    })
    const adapter = createStorageAdapter({ r2 })
    const fakeToken = 'firebase-id-token-xyz'
    const blob = new Blob(['webp-bytes'], { type: 'image/webp' })

    const rec = await adapter.uploadMedia(blob, {
      provider: 'r2',
      mimeType: 'image/webp',
      skipSanitize: true,
      skipQuotaCheck: true,
      getIdToken: async () => fakeToken,
    })

    assert.equal(rec.provider, 'r2')
    assert.equal(rec.url, 'https://media.luukyniem.com/uploads/abc123.webp')
    assert.equal(rec.path, 'uploads/abc123.webp')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, 'https://luukyniem-r2.the-momento.workers.dev')
    assert.equal(calls[0].init.method, 'POST')
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${fakeToken}`)
    assert.ok(calls[0].init.body instanceof FormData)
    assert.ok(calls[0].init.body.get('file'))

    const resolvedUrl = await adapter.getMediaUrl(rec)
    assert.equal(resolvedUrl, 'https://media.luukyniem.com/uploads/abc123.webp')

    const delRes = await adapter.deleteMedia(rec, {
      getIdToken: async () => fakeToken,
    })
    assert.equal(delRes.ok, true)
    assert.equal(calls.length, 2)
    assert.equal(calls[1].init.method, 'DELETE')
    assert.equal(calls[1].init.headers['Content-Type'], 'application/json')
    assert.equal(calls[1].init.headers.Authorization, `Bearer ${fakeToken}`)
    assert.deepEqual(JSON.parse(calls[1].init.body), {
      url: 'https://media.luukyniem.com/uploads/abc123.webp',
    })

    await assert.rejects(() =>
      r2.upload(blob, { mimeType: 'image/webp', getIdToken: async () => '' }),
    )
  } finally {
    globalThis.fetch = origFetch
  }
})

test('solo privacy and scoped link access rules hold true', async () => {
  const adapter = createStorageAdapter()
  const links = [{ id: 'l1', scope: 'couple', a: 'm1', b: 'm2', status: 'accepted' }]

  assert.equal(
    adapter.canMemberAccessAlbum({ ownerId: 'm1', category: 'solo', shareMode: 'linked' }, 'm2', links),
    false,
  )
  assert.equal(
    adapter.canMemberAccessAlbum({ ownerId: 'm1', category: 'couple', shareMode: 'linked' }, 'm2', links),
    true,
  )
  assert.equal(
    adapter.canMemberAccessAlbum({ ownerId: 'm1', category: 'family', shareMode: 'linked' }, 'm2', links),
    false,
  )
})

test('sample albums and guestbook load in sample mode without leaking into real accounts', async () => {
  const { seedMembers, seedLinks, seedAlbums, seedGuestbook, SHARED_SCOPES } = await import('../features/projects/projects.js')
  const adapter = createStorageAdapter()
  adapter.configureSeeds({
    members: [],
    links: [],
    albums: seedAlbums,
    guestbook: seedGuestbook,
    sharedScopes: SHARED_SCOPES,
  })

  assert.equal(seedMembers[0].name, 'Minh Anh')
  assert.ok(seedLinks.some((l) => l.scope === 'couple' && l.status === 'accepted'))
  assert.ok(seedLinks.some((l) => l.scope === 'family' && l.status === 'accepted'))
  assert.ok(seedLinks.some((l) => l.scope === 'friends' && l.status === 'accepted'))

  const sampleAlbums = adapter.getSampleAlbums()
  const sampleGuestbook = adapter.getSampleGuestbook()
  assert.equal(sampleAlbums.length, 5)
  assert.ok(sampleAlbums.every((a) => a.isSeed && a.isSample))
  assert.ok(sampleAlbums.every((a) => Array.isArray(a.gallery) && a.gallery.length === 5))
  assert.ok(sampleAlbums.every((a) => a.audioMedia?.url?.startsWith('preset://') && Boolean(a.particleType)))
  assert.ok(sampleGuestbook.length >= 4)
  assert.ok(sampleGuestbook.every((n) => n.isSample))

  const realAlbums = await adapter.getAllAlbums()
  const realGuestbook = await adapter.getGuestbook()
  const realMembers = await adapter.getMembers()
  const realLinks = await adapter.getLinks()
  assert.deepEqual(realAlbums, [])
  assert.deepEqual(realGuestbook, [])
  assert.deepEqual(realMembers, [])
  assert.deepEqual(realLinks, [])
})

test('memberPrefs featuredAlbumByCategory syncs with Firestore provider when cloud session is active', async () => {
  let cloudPrefsDoc = {
    ownerId: 'uid-alice',
    prefs: {
      sortOrder: 'newest',
      featuredAlbumByCategory: { family: 'alb-tet' },
    },
  }
  let savedPayloads = []
  const fakeFirebase = {
    async loadMemberPrefsFromCloud(uid) {
      assert.equal(uid, 'uid-alice')
      return structuredClone(cloudPrefsDoc)
    },
    async saveMemberPrefsToCloud(patch) {
      savedPayloads.push(structuredClone(patch))
      cloudPrefsDoc = {
        ...cloudPrefsDoc,
        prefs: { ...cloudPrefsDoc.prefs, ...patch },
      }
      return cloudPrefsDoc
    },
  }

  const adapter = createStorageAdapter({ firebase: fakeFirebase })
  adapter.setCloudSession({ enabled: true, uid: 'uid-alice', isAdmin: false })

  const loaded = await adapter.getMemberPrefsMap({ syncCloud: true, memberId: 'member-alice' })
  assert.deepEqual(loaded['member-alice'].featuredAlbumByCategory, { family: 'alb-tet' })

  const updated = await adapter.setMemberPrefs('member-alice', {
    featuredAlbumByCategory: { family: 'alb-tet', couple: 'alb-dalat' },
  })
  assert.deepEqual(updated['member-alice'].featuredAlbumByCategory, {
    family: 'alb-tet',
    couple: 'alb-dalat',
  })
  assert.equal(savedPayloads.length, 1)
  assert.deepEqual(savedPayloads[0].featuredAlbumByCategory, {
    family: 'alb-tet',
    couple: 'alb-dalat',
  })
  assert.deepEqual(cloudPrefsDoc.prefs.featuredAlbumByCategory, {
    family: 'alb-tet',
    couple: 'alb-dalat',
  })
})


