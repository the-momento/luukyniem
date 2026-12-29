// Provider lưu trữ media trên Cloudflare R2 Worker (xác thực qua Firebase ID Token).
// Không sử dụng mật khẩu cứng; mỗi yêu cầu POST/DELETE gửi header: Authorization: Bearer <idToken>.

import { isR2Configured, STORAGE_CONFIG } from '../../config/storage.js'
import { generateSecureFileName } from '../../core/crypto.js'

function inferResourceType(mimeType = '', isEncrypted = false) {
  if (isEncrypted) return 'raw'
  if (mimeType.startsWith('video/') || mimeType.startsWith('audio/')) return 'video'
  return 'image'
}

function inferExtension(mimeType = '', isEncrypted = false) {
  if (isEncrypted) return 'bin'
  if (mimeType === 'image/webp') return 'webp'
  if (mimeType === 'image/png') return 'png'
  if (mimeType.startsWith('image/')) return 'jpg'
  if (mimeType === 'video/webm') return 'webm'
  if (mimeType.startsWith('video/')) return 'mp4'
  if (mimeType.startsWith('audio/')) return 'webm'
  return 'bin'
}

function extractKeyFromUrl(url, publicBaseUrl = '') {
  const raw = String(url || '').trim()
  if (!raw) return ''
  try {
    const parsed = new URL(raw)
    const basePath = publicBaseUrl ? new URL(publicBaseUrl).pathname.replace(/\/+$/, '') : ''
    let pathname = parsed.pathname.replace(/^\/+/, '')
    if (basePath) {
      const cleanBase = basePath.replace(/^\/+/, '')
      if (pathname.startsWith(`${cleanBase}/`)) {
        pathname = pathname.slice(cleanBase.length + 1)
      }
    }
    return pathname
  } catch {
    return ''
  }
}

function validateUploadBlob(blob, { isEncrypted = false, mimeType = '', limits = {} } = {}) {
  if (!(blob instanceof Blob) || blob.size <= 0) {
    throw new Error('Tệp tải lên không hợp lệ hoặc bị rỗng.')
  }
  const normalizedMime = String(mimeType || blob.type || 'application/octet-stream')
    .trim()
    .toLowerCase()
    .split(';')[0]
  if (isEncrypted) {
    const maxBytes = Number(limits.maxEncryptedBytes || 25 * 1024 * 1024)
    if (blob.size > maxBytes) {
      throw new Error(`Tệp mã hóa vượt quá giới hạn (${Math.round(maxBytes / (1024 * 1024))} MB).`)
    }
    return normalizedMime || 'application/octet-stream'
  }
  const allowedImages = limits.allowedImageMimes || ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']
  const allowedAudio = limits.allowedAudioMimes || [
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/ogg',
    'audio/mp4',
    'audio/webm',
    'audio/aac',
    'audio/x-m4a',
  ]
  const allowedVideo = limits.allowedVideoMimes || ['video/mp4', 'video/webm', 'video/quicktime']
  if (allowedImages.includes(normalizedMime)) {
    const maxBytes = Number(limits.maxImageBytes || 10 * 1024 * 1024)
    if (blob.size > maxBytes) {
      throw new Error(`Ảnh vượt quá giới hạn (${Math.round(maxBytes / (1024 * 1024))} MB).`)
    }
    return normalizedMime
  }
  if (allowedAudio.includes(normalizedMime)) {
    const maxBytes = Number(limits.maxAudioBytes || 15 * 1024 * 1024)
    if (blob.size > maxBytes) {
      throw new Error(`Tệp nhạc vượt quá giới hạn (${Math.round(maxBytes / (1024 * 1024))} MB).`)
    }
    return normalizedMime
  }
  if (allowedVideo.includes(normalizedMime)) {
    const maxBytes = Number(limits.maxVideoBytes || 25 * 1024 * 1024)
    if (blob.size > maxBytes) {
      throw new Error(`Video vượt quá giới hạn (${Math.round(maxBytes / (1024 * 1024))} MB).`)
    }
    return normalizedMime
  }
  throw new Error(`Định dạng tệp "${normalizedMime}" không được phép tải lên.`)
}

export function createR2Provider(config = STORAGE_CONFIG.r2) {
  async function requireBearerToken(getIdToken) {
    if (typeof getIdToken !== 'function') {
      throw new Error('Thiếu hàm lấy Firebase ID Token để xác thực Cloudflare R2.')
    }
    const token = String((await getIdToken()) || '').trim()
    if (!token) {
      throw new Error('Không lấy được Firebase ID Token. Vui lòng đăng nhập lại.')
    }
    return token
  }

  return {
    name: 'r2',

    isReady() {
      return isR2Configured(config)
    },

    async upload(blob, { isEncrypted = false, mimeType = '', fileName = '', getIdToken } = {}) {
      if (!isR2Configured(config)) {
        throw new Error('Cloudflare R2 chưa được cấu hình (publicBaseUrl & uploadEndpoint).')
      }
      const resolvedMime = validateUploadBlob(blob, {
        isEncrypted,
        mimeType,
        limits: config.limits || STORAGE_CONFIG.r2.limits,
      })
      const idToken = await requireBearerToken(getIdToken)
      const ext = inferExtension(resolvedMime, isEncrypted)
      const finalFileName = String(fileName || generateSecureFileName(ext)).trim()
      const formData = new FormData()
      formData.append('file', blob, finalFileName)

      const res = await fetch(config.uploadEndpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        body: formData,
      })
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}))
        throw new Error(errBody.error || `Tải lên Cloudflare R2 thất bại (${res.status}).`)
      }
      const data = await res.json().catch(() => ({}))
      if (data.success === false) {
        throw new Error(data.error || 'Worker Cloudflare R2 từ chối tải tệp lên.')
      }
      const fileUrl = String(data.url || '').trim()
      const key = String(data.key || extractKeyFromUrl(fileUrl, config.publicBaseUrl) || finalFileName).trim()
      const resolvedUrl =
        fileUrl || `${String(config.publicBaseUrl || '').replace(/\/+$/, '')}/${key.replace(/^\/+/, '')}`
      if (!resolvedUrl || !/^https:\/\//i.test(resolvedUrl)) {
        throw new Error('Worker Cloudflare R2 không trả về đường dẫn HTTPS hợp lệ.')
      }
      return {
        provider: 'r2',
        url: resolvedUrl,
        path: key,
        resourceType: inferResourceType(resolvedMime, isEncrypted),
      }
    },

    async remove(fileOrUrl, { getIdToken } = {}) {
      if (!isR2Configured(config)) {
        throw new Error('Cloudflare R2 chưa được cấu hình.')
      }
      const targetUrl =
        typeof fileOrUrl === 'string' ? fileOrUrl.trim() : this.buildUrl(fileOrUrl)
      if (!targetUrl || !/^https:\/\//i.test(targetUrl)) {
        throw new Error('Đường dẫn tệp Cloudflare R2 cần xóa không hợp lệ.')
      }
      const idToken = await requireBearerToken(getIdToken)
      const endpoint = config.deleteEndpoint || config.uploadEndpoint
      const res = await fetch(endpoint, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ url: targetUrl }),
      })
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}))
        throw new Error(errBody.error || `Xóa tệp Cloudflare R2 thất bại (${res.status}).`)
      }
      const data = await res.json().catch(() => ({}))
      return { ok: data.success !== false, url: targetUrl }
    },

    buildUrl(mediaRecord) {
      const directUrl = String(mediaRecord?.url || '').trim()
      if (/^https?:\/\//i.test(directUrl)) return directUrl
      const base = String(config.publicBaseUrl || '').replace(/\/+$/, '')
      const path = String(mediaRecord?.path || '').replace(/^\/+/, '')
      if (!base || !path) return ''
      return `${base}/${path}`
    },

    async fetchBinary(mediaRecord) {
      const url = this.buildUrl(mediaRecord)
      if (!url) throw new Error('Thiếu đường dẫn tệp Cloudflare R2.')
      const res = await fetch(url)
      if (!res.ok) throw new Error(`Không thể tải tệp bảo mật từ R2 (${res.status}).`)
      return res.arrayBuffer()
    },
  }
}
