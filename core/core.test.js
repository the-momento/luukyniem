import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveFeaturePlan } from '../config/features.js'
import { createAppContext } from './context.js'
import { loadFeatures } from './featureLoader.js'
import { encryptMediaPayload, decryptMediaPayload } from './crypto.js'
import { escapeHtml, sanitizeUrl, toRelativeAssetPath } from './dom.js'

test('resolveFeaturePlan deduplicates and ignores unknown features', () => {
  const plan = resolveFeaturePlan(['alpha', 'missing', 'alpha', 'beta'], {
    alpha: { entry: './features/alpha.js', styles: ['./features/alpha.css'], optional: true },
    beta: { entry: './features/beta.js' },
  })
  assert.equal(plan.length, 2)
  assert.equal(plan[0].name, 'alpha')
  assert.deepEqual(plan[0].styles, ['./features/alpha.css'])
  assert.equal(plan[1].name, 'beta')
  assert.deepEqual(plan[1].styles, [])
})

test('loadFeatures loads valid modules, injects styles, and isolates missing modules', async () => {
  const ctx = createAppContext()
  const injected = []
  const result = await loadFeatures(ctx, {
    features: ['ok', 'broken'],
    manifest: {
      ok: { entry: './ok.js', styles: ['./ok.css'], optional: true },
      broken: { entry: './broken.js', styles: ['./broken.css'], optional: true },
    },
    styleLoader: async (href) => {
      injected.push(href)
      return true
    },
    importer: async (entry) => {
      if (entry === './broken.js') throw new Error('File deleted')
      return {
        init(context) {
          assert.equal(context, ctx)
          return { greet: (name) => `Chào ${name}` }
        },
      }
    },
  })

  assert.deepEqual(result.loaded, ['ok'])
  assert.equal(result.failed.length, 1)
  assert.equal(result.failed[0].name, 'broken')
  assert.equal(ctx.callFeature('ok', 'greet', () => 'fallback', 'An'), 'Chào An')
  assert.equal(ctx.callFeature('broken', 'greet', () => 'fallback', 'An'), 'fallback')
  assert.deepEqual(injected, ['./ok.css', './broken.css'])
})

test('AES-GCM encrypt/decrypt round-trips binary media payload', async () => {
  const sample = new TextEncoder().encode('Khoảnh khắc Đà Lạt 2026')
  const encrypted = await encryptMediaPayload(sample, 'text/plain')
  assert.ok(encrypted.iv.length > 0)
  assert.ok(encrypted.keyBase64.length > 0)
  assert.notDeepEqual(encrypted.cipherBytes, sample)

  const decrypted = await decryptMediaPayload(encrypted.cipherBytes, {
    keyBase64: encrypted.keyBase64,
    iv: encrypted.iv,
    mimeType: encrypted.mimeType,
  })
  assert.equal(new TextDecoder().decode(decrypted.plainBytes), 'Khoảnh khắc Đà Lạt 2026')
})

test('DOM helpers escape HTML and normalize relative asset paths', () => {
  assert.equal(escapeHtml('<img src=x onerror="1">'), '&lt;img src=x onerror=&quot;1&quot;&gt;')
  assert.equal(sanitizeUrl('javascript:alert(1)', './fallback.jpg'), './fallback.jpg')
  assert.equal(sanitizeUrl('./src/assets/images/a.jpg'), './src/assets/images/a.jpg')
  assert.equal(toRelativeAssetPath('/src/assets/images/a.jpg'), './src/assets/images/a.jpg')
})
