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

export function renderBrandLogoSvg({
  size = 36,
  className = 'brand-logo-svg',
  color = '#fff2a9',
  strokeWidth = 5,
  title = '',
} = {}) {
  const px = Math.max(12, Math.round(Number(size) || 36))
  const safeClass = className ? ` class="${escapeHtml(className)}"` : ''
  const a11y = title
    ? ` role="img" aria-label="${escapeHtml(title)}"`
    : ' aria-hidden="true"'
  return `<svg${safeClass} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${px}" height="${px}" focusable="false"${a11y}><g transform="rotate(-38 50 50) translate(11 0)"><path class="moon-crescent" d="M 62 15.4 A 36 36 0 1 0 62 84.6 A 36 36 0 0 1 62 15.4 Z" fill="${escapeHtml(color)}" stroke="${escapeHtml(color)}" stroke-width="${Number(strokeWidth) || 5}" stroke-linejoin="round" stroke-linecap="round"/><circle class="moon-full-disc" cx="52" cy="50" r="38.5" fill="${escapeHtml(color)}"/></g></svg>`
}

