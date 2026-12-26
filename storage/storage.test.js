import test from 'node:test'
import assert from 'node:assert/strict'
import { createMediaRecord, isMediaRecord } from './mediaRecord.js'
import { createStorageAdapter } from './storage.js'
import { createCloudinaryProvider } from './providers/cloudinaryProvider.js'
import { createR2Provider } from './providers/r2Provider.js'

test('createMediaRecord tags provider and strips iv/keyId when public', () => {
  const rec = createMediaRecord({
    provider: 'cloudinary',
    path: 'so-ky-niem/photo_1',
    isEncrypted: false,
    iv: 'should-be-cleared',
    mimeType: 'image/jpeg',
  })
  assert.equal(rec.provider, 'cloudinary')
  assert.equal(rec.path, 'so-ky-niem/photo_1')
  assert.equal(rec.isEncrypted, false)
  assert.equal(rec.iv, '')
  assert.equal(isMediaRecord(rec), true)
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

test('cloudinary and r2 records coexist cleanly via getMediaUrl', async () => {
  const cloudinary = createCloudinaryProvider({
    cloudName: 'demo-cloud',
    uploadPreset: 'unsigned_preset',
    folder: 'so-ky-niem',
  })
  const r2 = createR2Provider({
    publicBaseUrl: 'https://media.example.com',
    uploadEndpoint: 'https://upload.example.com',
  })
  const adapter = createStorageAdapter({ cloudinary, r2 })

  const cldUrl = await adapter.getMediaUrl({
    provider: 'cloudinary',
    path: 'so-ky-niem/dalat',
    isEncrypted: false,
    resourceType: 'image',
  })
  const r2Url = await adapter.getMediaUrl({
    provider: 'r2',
    path: 'albums/2026/tet.jpg',
    isEncrypted: false,
    resourceType: 'image',
  })

  assert.equal(cldUrl, 'https://res.cloudinary.com/demo-cloud/image/upload/f_auto,q_auto/so-ky-niem/dalat')
  assert.equal(r2Url, 'https://media.example.com/albums/2026/tet.jpg')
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
