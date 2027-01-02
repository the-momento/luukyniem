// Pure helpers for flexible album media (text-only Blog/Letter, images, uploaded video, YouTube/MP4 links).

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/
const DIRECT_VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v)(\?|#|$)/i
const YT_EMBED_URL_RE = /^https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([A-Za-z0-9_-]{11})(?:\?|$)/i

export function inferMediaType(item) {
  if (!item || typeof item !== 'object') return 'image'
  const rawType = String(item.type || '').trim().toLowerCase()
  if (rawType === 'embed' || rawType === 'video' || rawType === 'image') return rawType
  if (item.media?.resourceType === 'video') return 'video'
  const mime = String(item.media?.mimeType || item.mimeType || '').toLowerCase()
  if (mime.startsWith('video/')) return 'video'
  const src = String(item.src || item.remoteSrc || item.previewSrc || item.media?.url || '').trim()
  if (YT_EMBED_URL_RE.test(src)) return 'embed'
  if (DIRECT_VIDEO_EXT_RE.test(src)) return 'video'
  return 'image'
}

export function isVideoLikeType(type) {
  return type === 'video' || type === 'embed'
}

export function extractYouTubeId(raw) {
  const input = String(raw || '').trim()
  if (!input) return ''
  let url
  try {
    url = new URL(input)
  } catch {
    return ''
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return ''
  const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '')
  let id = ''
  if (host === 'youtu.be') {
    id = url.pathname.split('/').filter(Boolean)[0] || ''
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') {
      id = url.searchParams.get('v') || ''
    } else {
      const m = /^\/(embed|shorts|live)\/([^/?#]+)/.exec(url.pathname)
      if (m) id = m[2]
    }
  }
  return YT_ID_RE.test(id) ? id : ''
}

export function buildYouTubeEmbedUrl(rawOrId, { autoplay = false } = {}) {
  const input = String(rawOrId || '').trim()
  const id = YT_ID_RE.test(input) ? input : extractYouTubeId(input)
  if (!id) return ''
  const params = new URLSearchParams({ playsinline: '1', rel: '0' })
  if (autoplay) params.set('autoplay', '1')
  return `https://www.youtube-nocookie.com/embed/${id}?${params.toString()}`
}

export function parseExternalVideoUrl(raw) {
  const input = String(raw || '').trim()
  if (!input) {
    return { ok: false, error: 'Vui lòng dán liên kết YouTube hoặc link video HTTPS (.mp4, .webm, .mov).' }
  }
  if (/\s/.test(input)) {
    return { ok: false, error: 'Liên kết không hợp lệ (chứa khoảng trắng).' }
  }
  const ytId = extractYouTubeId(input)
  if (ytId) {
    return {
      ok: true,
      type: 'embed',
      provider: 'youtube',
      videoId: ytId,
      src: buildYouTubeEmbedUrl(ytId),
      poster: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
      label: 'Video YouTube',
    }
  }
  let url
  try {
    url = new URL(input)
  } catch {
    return { ok: false, error: 'Liên kết không đúng định dạng URL.' }
  }
  if (url.protocol !== 'https:') {
    return { ok: false, error: 'Chỉ chấp nhận liên kết video bảo mật bắt đầu bằng https://.' }
  }
  const href = url.href
  if (href.length > 1000) {
    return { ok: false, error: 'Liên kết quá dài (tối đa 1000 ký tự).' }
  }
  if (!DIRECT_VIDEO_EXT_RE.test(url.pathname + url.search)) {
    return {
      ok: false,
      error: 'Hãy dùng link YouTube hoặc đường dẫn trực tiếp tới tệp video (.mp4, .webm, .mov).',
    }
  }
  return {
    ok: true,
    type: 'video',
    provider: 'external',
    src: href,
    poster: '',
    label: 'Link video',
  }
}

export function getMediaPosterSrc(item) {
  if (!item || typeof item !== 'object') return ''
  const type = inferMediaType(item)
  const poster = String(item.posterPreview || item.posterRemote || item.poster || '').trim()
  if (poster) return poster
  if (type === 'embed') {
    const ytId = extractYouTubeId(item.src || item.remoteSrc || '')
    if (ytId) return `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`
    return ''
  }
  if (type === 'image') {
    return String(item.previewSrc || item.src || item.remoteSrc || item.media?.url || '').trim()
  }
  return ''
}

export function getAlbumVisualCover(album) {
  if (!album || typeof album !== 'object') return ''
  const direct = String(album.cover || album.coverMedia?.url || '').trim()
  if (direct && !DIRECT_VIDEO_EXT_RE.test(direct) && !YT_EMBED_URL_RE.test(direct)) {
    return direct
  }
  const gallery = Array.isArray(album.gallery) ? album.gallery : []
  for (const ph of gallery) {
    const poster = getMediaPosterSrc(ph)
    if (poster) return poster
  }
  return ''
}

export function getAlbumMediaCounts(album) {
  const gallery = Array.isArray(album?.gallery) ? album.gallery : []
  let images = 0
  let videos = 0
  for (const ph of gallery) {
    if (!ph || typeof ph !== 'object') continue
    const src = String(ph.previewSrc || ph.src || ph.remoteSrc || ph.media?.url || '').trim()
    if (!src) continue
    const type = inferMediaType(ph)
    if (type === 'video' || type === 'embed') videos += 1
    else images += 1
  }
  const coverOnly = !images && !videos && Boolean(getAlbumVisualCover(album))
  if (coverOnly) images = 1
  const total = images + videos
  return {
    images,
    videos,
    total,
    hasMedia: total > 0,
    hasVideo: videos > 0,
    isTextOnly: total === 0,
  }
}

export function formatAlbumMediaBadge(counts) {
  if (!counts || counts.isTextOnly) return 'Thư tay'
  if (counts.images && counts.videos) return `${counts.images} ảnh · ${counts.videos} video`
  if (counts.videos) return `${counts.videos} video`
  return `${counts.images} ảnh`
}

export function getAlbumExcerpt(album, maxLen = 140) {
  if (!album || typeof album !== 'object') return ''
  const raw = String(album.story || album.lead || album.quote || '').replace(/\s+/g, ' ').trim()
  if (!raw) return ''
  if (raw.length <= maxLen) return raw
  return raw.slice(0, Math.max(20, maxLen - 1)).trimEnd() + '…'
}

export function captureVideoPoster(file, { maxDim = 960, quality = 0.78, timeoutMs = 4500 } = {}) {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !file || typeof URL?.createObjectURL !== 'function') {
      resolve(null)
      return
    }
    let settled = false
    let objectUrl = ''
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.setAttribute('playsinline', '')
    video.setAttribute('webkit-playsinline', '')
    video.preload = 'metadata'
    video.style.position = 'fixed'
    video.style.width = '1px'
    video.style.height = '1px'
    video.style.opacity = '0'
    video.style.pointerEvents = 'none'

    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        video.pause()
        video.removeAttribute('src')
        video.load()
        video.remove()
      } catch {
        // ignore
      }
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl)
        } catch {
          // ignore
        }
      }
      resolve(result)
    }

    const timer = setTimeout(() => finish(null), timeoutMs)

    const grabFrame = () => {
      try {
        const vw = video.videoWidth || 0
        const vh = video.videoHeight || 0
        if (!vw || !vh) {
          finish(null)
          return
        }
        const scale = Math.min(1, maxDim / Math.max(vw, vh))
        const cw = Math.max(1, Math.round(vw * scale))
        const ch = Math.max(1, Math.round(vh * scale))
        const canvas = document.createElement('canvas')
        canvas.width = cw
        canvas.height = ch
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          finish(null)
          return
        }
        ctx.drawImage(video, 0, 0, cw, ch)
        const baseName = String(file.name || 'video').replace(/\.[^.]+$/, '')
        canvas.toBlob(
          (blob) => {
            if (!blob || !blob.size) {
              finish(null)
              return
            }
            const ext = blob.type === 'image/jpeg' ? 'jpg' : 'webp'
            const posterFile = new File([blob], `${baseName}-poster.${ext}`, {
              type: blob.type || 'image/webp',
            })
            finish(posterFile)
          },
          'image/webp',
          quality,
        )
      } catch {
        finish(null)
      }
    }

    video.addEventListener('error', () => finish(null), { once: true })
    video.addEventListener(
      'loadeddata',
      () => {
        const dur = Number(video.duration)
        if (Number.isFinite(dur) && dur > 0.35) {
          const target = Math.min(0.25, dur * 0.1)
          const onSeeked = () => grabFrame()
          video.addEventListener('seeked', onSeeked, { once: true })
          try {
            video.currentTime = target
          } catch {
            grabFrame()
          }
        } else {
          grabFrame()
        }
      },
      { once: true },
    )

    try {
      objectUrl = URL.createObjectURL(file)
      video.src = objectUrl
      video.load()
    } catch {
      finish(null)
    }
  })
}
