// Tiện ích DOM an toàn dùng chung giữa các ES Modules (không dùng window.*).

export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function sanitizeUrl(rawUrl, fallback = '') {
  const url = String(rawUrl ?? '').trim()
  if (!url) return fallback
  if (url.startsWith('./') || url.startsWith('../') || url.startsWith('#')) return url
  if (url.startsWith('blob:')) return url
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml)[;,]/i.test(url)) return url
  if (/^data:audio\/(?:mpeg|mp3|wav|ogg|mp4|webm|aac)[;,]/i.test(url)) return url
  if (/^https?:\/\//i.test(url)) return url
  return fallback
}

export function toRelativeAssetPath(rawPath) {
  const value = String(rawPath ?? '').trim()
  if (!value) return ''
  if (value.startsWith('/src/')) return `.${value}`
  if (value.startsWith('/mark.svg')) return `.${value}`
  return value
}
