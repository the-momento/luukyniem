// Provider lưu trữ media trên Cloudinary (giai đoạn đầu).
// Chỉ dùng cloudName và unsigned uploadPreset phía trình duyệt — tuyệt đối không nhúng API Secret.
// Không lưu cứng URL dài vào DB: chỉ lưu public_id (path) + resourceType + isEncrypted + iv.

import { isCloudinaryConfigured, STORAGE_CONFIG } from '../../config/storage.js'

function inferResourceType(mimeType = '', isEncrypted = false) {
  if (isEncrypted) return 'raw'
  if (mimeType.startsWith('video/') || mimeType.startsWith('audio/')) return 'video'
  if (mimeType.startsWith('image/')) return 'image'
  return 'raw'
}

export function createCloudinaryProvider(config = STORAGE_CONFIG.cloudinary) {
  return {
    name: 'cloudinary',

    isReady() {
      return isCloudinaryConfigured(config)
    },

    async upload(blob, { isEncrypted = false, mimeType = '', folder = config.folder } = {}) {
      if (!isCloudinaryConfigured(config)) {
        throw new Error('Cloudinary chưa được cấu hình (thiếu cloudName hoặc uploadPreset).')
      }
      const resourceType = inferResourceType(mimeType || blob?.type || '', isEncrypted)
      const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/${resourceType}/upload`
      const formData = new FormData()
      formData.append('file', blob, isEncrypted ? 'encrypted.bin' : 'media')
      formData.append('upload_preset', config.uploadPreset)
      if (folder) formData.append('folder', folder)

      const res = await fetch(endpoint, { method: 'POST', body: formData })
      if (!res.ok) {
        throw new Error(`Tải lên Cloudinary thất bại (${res.status}).`)
      }
      const payload = await res.json()
      return {
        provider: 'cloudinary',
        path: payload.public_id,
        resourceType: payload.resource_type || resourceType,
        width: payload.width,
        height: payload.height,
      }
    },

    buildUrl(mediaRecord, { cloudName = config.cloudName } = {}) {
      if (!cloudName || !mediaRecord?.path) return ''
      const resType = mediaRecord.isEncrypted ? 'raw' : mediaRecord.resourceType || 'image'
      const safePath = String(mediaRecord.path)
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/')
      const transform = resType === 'image' ? 'f_auto,q_auto/' : ''
      return `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/${resType}/upload/${transform}${safePath}`
    },

    async fetchBinary(mediaRecord) {
      const url = this.buildUrl(mediaRecord)
      if (!url) throw new Error('Thiếu đường dẫn tệp Cloudinary.')
      const res = await fetch(url)
      if (!res.ok) throw new Error(`Không thể tải tệp bảo mật từ Cloudinary (${res.status}).`)
      return res.arrayBuffer()
    },
  }
}
