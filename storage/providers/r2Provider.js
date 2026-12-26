// Khung Provider Cloudflare R2 sẵn sàng nâng cấp sau này.
// Khi chuyển defaultMediaProvider sang 'r2' trong config/storage.js,
// dữ liệu mới sẽ lưu { provider: 'r2', path, isEncrypted, iv },
// trong khi dữ liệu cũ { provider: 'cloudinary', ... } vẫn được đọc song song bình thường.

import { isR2Configured, STORAGE_CONFIG } from '../../config/storage.js'

export function createR2Provider(config = STORAGE_CONFIG.r2) {
  return {
    name: 'r2',

    isReady() {
      return isR2Configured(config)
    },

    async upload(blob, { isEncrypted = false, mimeType = '', key = '' } = {}) {
      if (!isR2Configured(config)) {
        throw new Error('Cloudflare R2 chưa được cấu hình (publicBaseUrl & uploadEndpoint).')
      }
      const objectKey = key || `media/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      const res = await fetch(config.uploadEndpoint, {
        method: 'POST',
        headers: {
          'X-Object-Key': objectKey,
          'Content-Type': isEncrypted ? 'application/octet-stream' : mimeType || 'application/octet-stream',
        },
        body: blob,
      })
      if (!res.ok) {
        throw new Error(`Tải lên Cloudflare R2 thất bại (${res.status}).`)
      }
      const data = await res.json().catch(() => ({}))
      return {
        provider: 'r2',
        path: data.key || objectKey,
        resourceType: isEncrypted ? 'raw' : mimeType.startsWith('video/') ? 'video' : mimeType.startsWith('audio/') ? 'video' : 'image',
      }
    },

    buildUrl(mediaRecord) {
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
