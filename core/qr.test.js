import assert from 'node:assert/strict'
import test from 'node:test'
import { encodeQrMatrix } from './qr.js'
import { buildPublicAlbumUrl, formatVnd, DEFAULT_SITE_CONFIG } from '../features/legal/legal.js'
import { validateAccountInput } from '../features/auth/auth.js'

test('encodeQrMatrix encodes luukyniem.com share URL into valid square matrix with finder patterns', () => {
  const url = buildPublicAlbumUrl('da-lat-2026-abc123def456')
  assert.equal(url, 'https://luukyniem.com/?id=da-lat-2026-abc123def456')

  const qr = encodeQrMatrix(url)
  assert.ok(qr.version >= 2 && qr.version <= 10)
  assert.equal(qr.size, 17 + qr.version * 4)
  assert.equal(qr.modules.length, qr.size)
  assert.equal(qr.modules[0].length, qr.size)

  // Verify top-left finder outer border and center dark module
  for (let i = 0; i < 7; i += 1) {
    assert.equal(qr.modules[0][i], 1)
    assert.equal(qr.modules[6][i], 1)
    assert.equal(qr.modules[i][0], 1)
    assert.equal(qr.modules[i][6], 1)
  }
  assert.equal(qr.modules[3][3], 1)
  // Dark module at (4 * version + 9, 8)
  assert.equal(qr.modules[4 * qr.version + 9][8], 1)
  // Quiet separator white pixel next to top-left finder
  assert.equal(qr.modules[0][7], 0)
  assert.equal(qr.modules[7][0], 0)
})

test('encodeQrMatrix supports Vietnamese UTF-8 text and rejects empty or oversized payloads', () => {
  const qr = encodeQrMatrix('Lưu Kỷ Niệm — LuuKyNiem.com')
  assert.ok(qr.size >= 25)
  assert.throws(() => encodeQrMatrix(''))
  assert.throws(() => encodeQrMatrix('a'.repeat(250)))
})

test('validateAccountInput enforces mandatory terms acceptance on registration', () => {
  const blocked = validateAccountInput({
    mode: 'register',
    displayName: 'An',
    username: 'an_2026',
    password: 'password123',
    gmail: 'an@gmail.com',
    termsAccepted: false,
  })
  assert.match(blocked, /Điều khoản sử dụng/)

  const allowed = validateAccountInput({
    mode: 'register',
    displayName: 'An',
    username: 'an_2026',
    password: 'password123',
    gmail: 'an@gmail.com',
    termsAccepted: true,
  })
  assert.equal(allowed, '')
})

test('DEFAULT_SITE_CONFIG leaves support email empty and MST placeholder safe', () => {
  assert.equal(DEFAULT_SITE_CONFIG.supportEmail, '')
  assert.equal(DEFAULT_SITE_CONFIG.taxCode, 'Đang cập nhật')
  assert.equal(formatVnd(0), 'Liên hệ báo giá')
  assert.equal(formatVnd(199000), '199.000 đ')
})
