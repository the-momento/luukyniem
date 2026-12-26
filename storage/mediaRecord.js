// Chuẩn hóa đối tượng mediaRecord gắn nhãn nguồn để đọc song song dữ liệu cũ (Cloudinary)
// và dữ liệu mới (Cloudflare R2 / local) mà không lưu cứng URL dài trong database.
// Mặc định sinh path ngẫu nhiên mật mã để chống dò quét ID tuần tự.

import { generateSecureFileName, generateSecureId } from '../core/crypto.js'

export const MEDIA_PROVIDERS = Object.freeze(['local', 'cloudinary', 'r2'])

/**
 * @param {{
 *   provider: 'local' | 'cloudinary' | 'r2',
 *   path?: string,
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

  return {
    id: generateSecureId('med', 24),
    provider,
    path: safePath,
    isEncrypted,
    iv: isEncrypted ? String(input?.iv || '') : '',
    mimeType: String(input?.mimeType || 'application/octet-stream'),
    keyId: isEncrypted ? String(input?.keyId || '') : '',
    resourceType: input?.resourceType || 'image',
    width: Number(input?.width || 0) || undefined,
    height: Number(input?.height || 0) || undefined,
    sizeBytes: Number(input?.sizeBytes || 0) || undefined,
    sanitized: Boolean(input?.sanitized),
  }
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
