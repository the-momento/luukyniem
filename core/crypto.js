// Tiện ích mật mã & làm sạch ảnh ngay trên trình duyệt bằng Web Crypto API:
// - Tạo ID ngẫu nhiên mật mã (crypto.randomUUID / >= 20 ký tự) chống dò quét
// - Dẫn xuất khóa PBKDF2-SHA256 + mã hóa/giải mã AES-GCM 256-bit cho nội dung & file media riêng tư
// - Sinh Mã khôi phục (Recovery Key) hiển thị 1 lần khi tạo phòng riêng tư
// - Sinh mã OTP 6 số (dùng CSPRNG) và mật khẩu mạnh ngẫu nhiên 12 ký tự
// - sanitizeImage(file): vẽ lại ảnh lên <canvas> & nén sang .webp để xóa sạch 100% EXIF/GPS

const ALGORITHM = 'AES-GCM'
const KEY_LENGTH = 256
const IV_LENGTH = 12
const PBKDF2_ITERATIONS = 150000
const encoder = new TextEncoder()
const decoder = new TextDecoder()

function getSubtleCrypto() {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) {
    throw new Error('Trình duyệt hiện tại không hỗ trợ Web Crypto API.')
  }
  return subtle
}

function getRandomBytes(length) {
  const out = new Uint8Array(length)
  globalThis.crypto.getRandomValues(out)
  return out
}

export function bytesToBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(arr).toString('base64')
  }
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < arr.length; i += chunkSize) {
    binary += String.fromCharCode(...arr.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

export function base64ToBytes(base64) {
  const clean = String(base64 || '').trim()
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(clean, 'base64'))
  }
  const binary = atob(clean)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

function bytesToBase62(bytes, length) {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
  let out = ''
  for (let i = 0; i < bytes.length && out.length < length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length]
  }
  return out
}

/**
 * Tạo ID ngẫu nhiên mật mã an toàn (>= 20 ký tự, không dùng số thứ tự dễ đoán).
 */
export function generateSecureId(prefix = '', length = 24) {
  const cleanPrefix = String(prefix || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
  const body =
    typeof globalThis.crypto?.randomUUID === 'function' && length >= 24 && !prefix
      ? globalThis.crypto.randomUUID().replace(/-/g, '')
      : bytesToBase62(getRandomBytes(Math.max(20, length)), Math.max(20, length))
  return cleanPrefix ? `${cleanPrefix}_${body}` : body
}

/**
 * Sinh tên tệp lưu trữ ngẫu nhiên mật mã không chứa tên gốc nhạy cảm của khách hàng.
 */
export function generateSecureFileName(ext = 'webp') {
  const cleanExt = String(ext || 'bin')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 8)
  const id = generateSecureId('obj', 24)
  return cleanExt ? `${id}.${cleanExt}` : id
}

/**
 * Sinh mã khôi phục (Recovery Key) định dạng dễ lưu: SKN-XXXX-XXXX-XXXX-XXXX-XXXX.
 */
export function generateRecoveryKey() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const raw = getRandomBytes(20)
  let chars = ''
  for (let i = 0; i < 20; i += 1) {
    chars += alphabet[raw[i] % alphabet.length]
  }
  return `SKN-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}-${chars.slice(12, 16)}-${chars.slice(16, 20)}`
}

/**
 * Sinh mã OTP 6 chữ số ngẫu nhiên bằng CSPRNG.
 */
export function generateOtpCode() {
  const arr = new Uint32Array(1)
  globalThis.crypto.getRandomValues(arr)
  return String(arr[0] % 1000000).padStart(6, '0')
}

/**
 * Sinh mật khẩu ngẫu nhiên mạnh 12 ký tự (đủ chữ hoa, chữ thường, số và ký tự đặc biệt).
 */
export function generateStrongPassword(length = 12) {
  const size = Math.max(12, length)
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghijkmnopqrstuvwxyz'
  const digits = '23456789'
  const symbols = '!@#$%^&*-_+='
  const all = upper + lower + digits + symbols
  const pick = (pool, byte) => pool[byte % pool.length]
  const bytes = getRandomBytes(size + 8)
  const chars = [
    pick(upper, bytes[0]),
    pick(lower, bytes[1]),
    pick(digits, bytes[2]),
    pick(symbols, bytes[3]),
  ]
  for (let i = 4; i < size; i += 1) {
    chars.push(pick(all, bytes[i]))
  }
  // Fisher-Yates shuffle bằng CSPRNG
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = getRandomBytes(1)[0] % (i + 1)
    const tmp = chars[i]
    chars[i] = chars[j]
    chars[j] = tmp
  }
  return chars.join('')
}

/**
 * Băm SHA-256 (trả về hex) — dùng để lưu OTP hash / khóa tra cứu không lộ dữ liệu thô.
 */
export async function sha256Hex(value) {
  const subtle = getSubtleCrypto()
  const digest = await subtle.digest('SHA-256', encoder.encode(String(value || '')))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function generateEncryptionKey() {
  const subtle = getSubtleCrypto()
  return subtle.generateKey({ name: ALGORITHM, length: KEY_LENGTH }, true, ['encrypt', 'decrypt'])
}

export async function exportKeyBase64(cryptoKey) {
  const subtle = getSubtleCrypto()
  const raw = await subtle.exportKey('raw', cryptoKey)
  return bytesToBase64(new Uint8Array(raw))
}

export async function importKeyBase64(keyBase64) {
  const subtle = getSubtleCrypto()
  const raw = base64ToBytes(keyBase64)
  return subtle.importKey('raw', raw, { name: ALGORITHM, length: KEY_LENGTH }, true, [
    'encrypt',
    'decrypt',
  ])
}

/**
 * Dẫn xuất khóa AES-GCM 256-bit từ mật khẩu hoặc Recovery Key bằng PBKDF2-SHA256.
 * Mật khẩu thô không bao giờ rời khỏi trình duyệt.
 */
export async function deriveKeyFromPassword(password, saltBase64 = '') {
  const subtle = getSubtleCrypto()
  const cleanSecret = String(password || '')
  if (!cleanSecret) throw new Error('Vui lòng nhập mật khẩu hoặc mã khôi phục.')
  const saltBytes = saltBase64 ? base64ToBytes(saltBase64) : getRandomBytes(16)
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(cleanSecret),
    'PBKDF2',
    false,
    ['deriveKey', 'deriveBits'],
  )
  const key = await subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: ALGORITHM, length: KEY_LENGTH },
    true,
    ['encrypt', 'decrypt'],
  )
  return {
    key,
    salt: bytesToBase64(saltBytes),
    iterations: PBKDF2_ITERATIONS,
  }
}

/**
 * Tạo bản băm mật khẩu salted PBKDF2 (không bao giờ lưu mật khẩu thô).
 */
export async function hashPasswordPbkdf2(password, saltBase64 = '') {
  const subtle = getSubtleCrypto()
  const saltBytes = saltBase64 ? base64ToBytes(saltBase64) : getRandomBytes(16)
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(String(password || '')),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  )
  return {
    hash: bytesToBase64(new Uint8Array(bits)),
    salt: bytesToBase64(saltBytes),
    iterations: PBKDF2_ITERATIONS,
  }
}

export async function verifyPasswordPbkdf2(password, stored) {
  if (!stored?.hash || !stored?.salt) return false
  const derived = await hashPasswordPbkdf2(password, stored.salt)
  const a = derived.hash
  const b = stored.hash
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

/**
 * Mã hóa chuỗi hoặc JSON object (tiêu đề, thư tay, lời nhắn riêng tư) bằng khóa CryptoKey hoặc password.
 */
export async function encryptTextPayload(plaintext, options = {}) {
  const subtle = getSubtleCrypto()
  const ivBytes = getRandomBytes(IV_LENGTH)
  const rawString = typeof plaintext === 'string' ? plaintext : JSON.stringify(plaintext)

  let key = options.key
  let salt = options.salt || ''
  let keyBase64 = ''
  if (!key && options.password) {
    const derived = await deriveKeyFromPassword(options.password, options.salt)
    key = derived.key
    salt = derived.salt
  } else if (!key && options.keyBase64) {
    key = await importKeyBase64(options.keyBase64)
  } else if (!key) {
    key = await generateEncryptionKey()
    keyBase64 = await exportKeyBase64(key)
  }

  const cipherBuffer = await subtle.encrypt(
    { name: ALGORITHM, iv: ivBytes },
    key,
    encoder.encode(rawString),
  )
  return {
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
    iv: bytesToBase64(ivBytes),
    salt,
    ...(keyBase64 ? { keyBase64 } : {}),
    alg: 'AES-GCM-256',
  }
}

export async function decryptTextPayload(envelope, options = {}) {
  const subtle = getSubtleCrypto()
  if (!envelope?.ciphertext || !envelope?.iv) {
    throw new Error('Gói dữ liệu mã hóa không hợp lệ.')
  }
  let key = options.key
  if (!key && options.password) {
    const derived = await deriveKeyFromPassword(options.password, envelope.salt || options.salt)
    key = derived.key
  } else if (!key && options.keyBase64) {
    key = await importKeyBase64(options.keyBase64)
  }
  if (!key) {
    throw new Error('Thiếu khóa hoặc mật khẩu để giải mã nội dung riêng tư.')
  }
  const plainBuffer = await subtle.decrypt(
    { name: ALGORITHM, iv: base64ToBytes(envelope.iv) },
    key,
    base64ToBytes(envelope.ciphertext),
  )
  return decoder.decode(new Uint8Array(plainBuffer))
}

/**
 * Mã hóa một Blob/File hoặc ArrayBuffer bằng AES-GCM 256-bit.
 * @returns {Promise<{ cipherBytes: Uint8Array, cipherBlob: Blob, iv: string, keyBase64: string, mimeType: string }>}
 */
export async function encryptMediaPayload(input, mimeType = '') {
  const subtle = getSubtleCrypto()
  const key = await generateEncryptionKey()
  const ivBytes = getRandomBytes(IV_LENGTH)

  let plainBuffer
  let resolvedMime = mimeType
  if (input instanceof ArrayBuffer) {
    plainBuffer = input
  } else if (ArrayBuffer.isView(input)) {
    plainBuffer = input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength)
  } else if (input && typeof input.arrayBuffer === 'function') {
    plainBuffer = await input.arrayBuffer()
    if (!resolvedMime && input.type) resolvedMime = input.type
  } else {
    throw new Error('Dữ liệu cần mã hóa không hợp lệ.')
  }

  const cipherBuffer = await subtle.encrypt({ name: ALGORITHM, iv: ivBytes }, key, plainBuffer)
  const cipherBytes = new Uint8Array(cipherBuffer)
  const keyBase64 = await exportKeyBase64(key)
  const cipherBlob = new Blob([cipherBytes], { type: 'application/octet-stream' })

  return {
    cipherBytes,
    cipherBlob,
    iv: bytesToBase64(ivBytes),
    keyBase64,
    mimeType: resolvedMime || 'application/octet-stream',
  }
}

/**
 * Giải mã dữ liệu AES-GCM đã mã hóa bằng keyBase64 và iv (base64).
 * @returns {Promise<{ plainBytes: Uint8Array, blob: Blob }>}
 */
export async function decryptMediaPayload(
  cipherInput,
  { keyBase64, iv, mimeType = 'application/octet-stream' },
) {
  const subtle = getSubtleCrypto()
  if (!keyBase64 || !iv) {
    throw new Error('Thiếu khóa hoặc IV để giải mã tệp riêng tư.')
  }
  const key = await importKeyBase64(keyBase64)
  const ivBytes = base64ToBytes(iv)

  let cipherBuffer
  if (cipherInput instanceof ArrayBuffer) {
    cipherBuffer = cipherInput
  } else if (ArrayBuffer.isView(cipherInput)) {
    cipherBuffer = cipherInput.buffer.slice(
      cipherInput.byteOffset,
      cipherInput.byteOffset + cipherInput.byteLength,
    )
  } else if (cipherInput && typeof cipherInput.arrayBuffer === 'function') {
    cipherBuffer = await cipherInput.arrayBuffer()
  } else {
    throw new Error('Dữ liệu mã hóa không hợp lệ.')
  }

  const plainBuffer = await subtle.decrypt({ name: ALGORITHM, iv: ivBytes }, key, cipherBuffer)
  const plainBytes = new Uint8Array(plainBuffer)
  return {
    plainBytes,
    blob: new Blob([plainBytes], { type: mimeType || 'application/octet-stream' }),
  }
}

/**
 * Vẽ lại ảnh qua <canvas> và nén sang định dạng .webp để xóa sạch 100% tọa độ GPS, EXIF & metadata thiết bị.
 * @param {File|Blob} file
 * @param {{ maxDim?: number, quality?: number }} [options]
 * @returns {Promise<{ file: File|Blob, width: number, height: number, sanitized: boolean, originalSize: number, cleanSize: number }>}
 */
export async function sanitizeImage(file, options = {}) {
  const maxDim = Number(options.maxDim) || 1920
  const quality = Number(options.quality) || 0.86
  const originalSize = Number(file?.size || 0)

  if (!file || !String(file.type || '').startsWith('image/')) {
    return {
      file,
      width: 0,
      height: 0,
      sanitized: false,
      originalSize,
      cleanSize: originalSize,
    }
  }

  // Không can thiệp SVG hoặc môi trường không có DOM canvas (ví dụ unit test Node)
  if (
    String(file.type).includes('svg') ||
    typeof document === 'undefined' ||
    typeof URL?.createObjectURL !== 'function'
  ) {
    return {
      file,
      width: 0,
      height: 0,
      sanitized: false,
      originalSize,
      cleanSize: originalSize,
    }
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh để khử EXIF/GPS.'))
      el.src = objectUrl
    })

    let width = img.naturalWidth || img.width
    let height = img.naturalHeight || img.height
    if (width > maxDim || height > maxDim) {
      const scale = Math.min(maxDim / width, maxDim / height)
      width = Math.max(1, Math.round(width * scale))
      height = Math.max(1, Math.round(height * scale))
    }

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Không thể khởi tạo canvas để làm sạch ảnh.')
    ctx.drawImage(img, 0, 0, width, height)

    const webpBlob = await new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/webp', quality)
    })

    if (!webpBlob) {
      return {
        file,
        width,
        height,
        sanitized: false,
        originalSize,
        cleanSize: originalSize,
      }
    }

    const cleanName = generateSecureFileName('webp')
    const cleanFile =
      typeof File === 'function'
        ? new File([webpBlob], cleanName, { type: 'image/webp' })
        : webpBlob

    return {
      file: cleanFile,
      width,
      height,
      sanitized: true,
      originalSize,
      cleanSize: Number(cleanFile.size || webpBlob.size || 0),
    }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
