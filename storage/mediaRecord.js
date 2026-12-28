// Chuẩn hóa đối tượng mediaRecord gắn nhãn nguồn lưu trữ (Cloudflare R2 / local).
// Mặc định sinh path ngẫu nhiên mật mã để chống dò quét ID tuần tự.

import { generateSecureFileName, generateSecureId } from '../core/crypto.js'

export const MEDIA_PROVIDERS = Object.freeze(['local', 'r2'])

/**
 * @param {{
 *   provider: 'local' | 'r2',
 *   path?: string,
 *   url?: string,
 *   isEncrypted?: boolean,
 *   iv?: string,
 *   mimeType?: string,
 *   keyId?: string,
 *   resourceType?: 'image' | 'video' | 'raw',
 *   width?: number,
 *   height?: number,
 *   sizeBytes?: number,
 *   sanitized?: boolean,
 * }} input
 */
export function createMediaRecord(input) {
  const provider = MEDIA_PROVIDERS.includes(input?.provider) ? input.provider : 'local'
  const isEncrypted = Boolean(input?.isEncrypted)
  const fallbackExt = isEncrypted
    ? 'bin'
    : String(input?.mimeType || '').includes('webp')
      ? 'webp'
      : 'bin'
  const rawPath = String(input?.path || '').trim()
  const safePath = rawPath || generateSecureFileName(fallbackExt)
  const rawUrl = String(input?.url || '').trim()
  const safeUrl = provider === 'r2' && /^https?:\/\//i.test(rawUrl) ? rawUrl : ''

  const width = Number(input?.width || 0)
  const height = Number(input?.height || 0)
  const sizeBytes = Number(input?.sizeBytes || 0)

  const record = {
    id: generateSecureId('med', 24),
    provider,
    path: safePath,
    isEncrypted,
    iv: isEncrypted ? String(input?.iv || '') : '',
    mimeType: String(input?.mimeType || 'application/octet-stream'),
    keyId: isEncrypted ? String(input?.keyId || '') : '',
    resourceType: input?.resourceType || 'image',
    sanitized: Boolean(input?.sanitized),
  }
  if (safeUrl) record.url = safeUrl
  if (width > 0) record.width = width
  if (height > 0) record.height = height
  if (sizeBytes > 0) record.sizeBytes = sizeBytes
  return record
}

export function isMediaRecord(value) {
  return Boolean(
    value &&
      typeof value === 'object' &&
      MEDIA_PROVIDERS.includes(value.provider) &&
      typeof value.path === 'string' &&
      value.path.length > 0,
  )
}
