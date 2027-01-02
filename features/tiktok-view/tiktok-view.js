// Khung xem album vuốt 2 chiều toàn màn hình (TikTok × Stories).
// - Engine kéo vật lý 1:1 bằng GPU translate3d (không dùng CSS Scroll Snap lồng nhau)
// - Nhận diện vận tốc hất nhanh (flick) + lực cản đàn hồi (rubber-band) + pre-decode ảnh kế
// - Chuyển Album bằng vuốt ngang (hé lộ tên album kế) hoặc Album Pill + Bottom Sheet Drawer

import { escapeHtml, sanitizeUrl } from '../../core/dom.js'
import {
  buildYouTubeEmbedUrl,
  formatAlbumMediaBadge,
  getAlbumExcerpt,
  getAlbumMediaCounts,
  getAlbumVisualCover,
  getMediaPosterSrc,
  inferMediaType,
} from '../../core/media.js'
import { createEffectsController } from './tiktok-effects.js'
import {
  buildStoryData,
  createStoryController,
  renderStoryOverlayContent,
} from './tiktok-story.js'

export const VIEWER_MODE_KEY = 'lkn_viewer_mode'

const EDGE_GUARD_PX = 24
const AXIS_LOCK_PX = 6
const FLICK_VELOCITY_PX_MS = 0.35
const SNAP_DISTANCE_RATIO = 0.22
const RUBBER_BAND_FACTOR = 0.28
const MAX_DOTS = 16
const CONTROLS_AUTO_HIDE_MS = 4500
const DRAWER_CLOSE_DRAG_PX = 85

const CATEGORY_LABELS = {
  solo: 'Bản thân',
  couple: 'Cặp đôi',
  family: 'Gia đình',
  friends: 'Bạn bè',
  pets: 'Thú cưng',
}

const ICON_CLASSIC = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 15l5-5 4 4 3-3 6 6"/></svg>`
const ICON_GYRO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9"/><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-24 12 12)"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/></svg>`
const ICON_SOUND_ON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.2a9.5 9.5 0 0 1 0 13.6"/></svg>`
const ICON_SOUND_OFF = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M22 9l-6 6"/><path d="M16 9l6 6"/></svg>`
const ICON_CHEVRON_DOWN = `<svg class="ttv-pill-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val))
}

function isMobileViewport() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(max-width: 768px), (pointer: coarse)').matches
}

export function getPreferredMode() {
  try {
    const saved = localStorage.getItem(VIEWER_MODE_KEY)
    if (saved === 'tiktok' || saved === 'classic') return saved
  } catch {
    // ignore storage errors
  }
  return isMobileViewport() ? 'tiktok' : 'classic'
}

export function setPreferredMode(mode) {
  const clean = mode === 'tiktok' ? 'tiktok' : 'classic'
  try {
    localStorage.setItem(VIEWER_MODE_KEY, clean)
  } catch {
    // ignore storage errors
  }
  return clean
}

function cleanMediaSrc(raw) {
  const s = String(raw || '').trim()
  if (!s) return ''
  if (s.startsWith('blob:') || s.startsWith('data:image/')) return s
  return sanitizeUrl(s)
}

function buildAlbumSlides(album) {
  const rawGallery = Array.isArray(album?.gallery) ? album.gallery : []
  const seen = new Set()
  const slides = []

  const pushSlide = (item) => {
    const type = inferMediaType(item)
    const src = cleanMediaSrc(item?.src)
    const poster = cleanMediaSrc(getMediaPosterSrc(item))
    const key = `${type}:${src || poster}`
    if (!src || seen.has(key)) return
    seen.add(key)
    slides.push({
      type,
      src,
      poster,
      alt: String(item?.alt || item?.caption || album?.title || 'Kỷ niệm').trim(),
      caption: String(item?.caption || '').trim(),
      credit: String(item?.credit || '').trim(),
    })
  }

  for (const ph of rawGallery) {
    if (ph && typeof ph === 'object') pushSlide(ph)
  }

  if (!slides.length) {
    const coverSrc = cleanMediaSrc(album?.cover)
    if (coverSrc) {
      slides.push({
        type: 'image',
        src: coverSrc,
        poster: '',
        alt: String(album?.alt || album?.title || 'Ảnh bìa').trim(),
        caption: '',
        credit: '',
      })
    }
  }

  if (!slides.length) {
    slides.push({
      type: 'text',
      src: '',
      poster: '',
      alt: String(album?.title || 'Kỷ niệm'),
      caption: '',
      credit: '',
    })
  }

  return slides
}

function getAlbumMetaSubtitle(entry) {
  const counts = getAlbumMediaCounts(entry.album)
  const parts = [formatAlbumMediaBadge(counts)]
  const cat =
    String(entry.album?.categoryLabel || '').trim() || CATEGORY_LABELS[entry.album?.category] || ''
  if (cat) parts.push(cat)
  if (entry.album?.year) parts.push(String(entry.album.year))
  return parts.join(' · ')
}

function computeSnapDurationMs(remainingPx, totalPx, velocityPxMs) {
  const ratio = clamp(Math.abs(remainingPx) / Math.max(1, totalPx), 0.15, 1)
  const vBoost = clamp(Math.abs(velocityPxMs) * 75, 0, 90)
  return Math.round(clamp(190 + ratio * 130 - vBoost, 175, 320))
}

function createViewer(context) {
  let active = null

  function close({ immediate = false } = {}) {
    if (!active) return
    const session = active
    active = null

    if (session.controlsTimer) {
      clearTimeout(session.controlsTimer)
      session.controlsTimer = 0
    }
    if (session.toastTimer) {
      clearTimeout(session.toastTimer)
      session.toastTimer = 0
    }
    if (session.animEndTimer) {
      clearTimeout(session.animEndTimer)
      session.animEndTimer = 0
    }

    session.root.querySelectorAll('video').forEach((v) => {
      try {
        v.pause()
        v.removeAttribute('src')
        v.load()
      } catch {
        // ignore
      }
    })
    session.root.querySelectorAll('iframe').forEach((f) => f.remove())
    session.storyCtrl?.destroy()
    session.effectsCtrl?.destroy()
    session.cleanupListeners()
    document.documentElement.classList.remove('has-tiktok-viewer')

    const { root } = session
    root.classList.remove(
      'is-open',
      'is-story-visible',
      'is-controls-visible',
      'is-zoomed',
      'is-drawer-open',
      'is-dragging-x',
      'is-dragging-y',
      'is-gyro-active',
    )
    if (immediate) {
      root.remove()
    } else {
      setTimeout(() => {
        root.remove()
      }, 240)
    }

    session.onClose?.({
      albumIndex: session.albumIndex,
      photoIndex: session.photoIndexByAlbum[session.albumIndex] || 0,
      album: session.albums[session.albumIndex] || null,
    })
  }

  function open({ albums = [], albumIndex = 0, photoIndex = 0, onSwitchToClassic, onClose } = {}) {
    if (!Array.isArray(albums) || !albums.length) return false
    if (active) close({ immediate: true })

    const preparedAlbums = albums.map((album) => {
      const slides = buildAlbumSlides(album)
      const thumb = cleanMediaSrc(getAlbumVisualCover(album)) || (slides[0]?.type === 'image' ? slides[0].src : slides[0]?.poster || '')
      return { album, slides, thumb }
    })

    const startAlbumIdx = clamp(Number(albumIndex) || 0, 0, preparedAlbums.length - 1)
    const startPhotoIdx = clamp(
      Number(photoIndex) || 0,
      0,
      preparedAlbums[startAlbumIdx].slides.length - 1,
    )
    const photoIndexByAlbum = preparedAlbums.map((_, idx) =>
      idx === startAlbumIdx ? startPhotoIdx : 0,
    )

    const root = document.createElement('div')
    root.className = 'ttv-root'
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', 'Xem album kiểu vuốt toàn màn hình')

    const columnsHtml = preparedAlbums
      .map((entry, aIdx) => {
        const album = entry.album || {}
        const catText = String(album.categoryLabel || CATEGORY_LABELS[album.category] || 'Kỷ niệm')
        const pvFont = ['editorial', 'modern', 'hand'].includes(album.fontStyle) ? album.fontStyle : 'editorial'
        const pvSize = ['sm', 'md', 'lg'].includes(album.textSize) ? album.textSize : 'md'
        const slidesHtml = entry.slides
          .map((sl, pIdx) => {
            const topPct = pIdx * 100
            if (sl.type === 'text' || !sl.src) {
              const storyParas = String(album.story || album.lead || '').trim()
                .split(/\n{2,}/)
                .filter(Boolean)
                .map((para) => `<p>${escapeHtml(para).replace(/\n/g, '<br>')}</p>`)
                .join('')
              const excerpt = storyParas || (getAlbumExcerpt(album, 320) ? `<p>${escapeHtml(getAlbumExcerpt(album, 320))}</p>` : '')
              return `<div class="ttv-slide is-text-slide" data-album-idx="${aIdx}" data-photo-idx="${pIdx}" style="top:${topPct}%; --card-surface: ${escapeHtml(album.surface || '#1f1c18')}; --card-color: ${escapeHtml(album.color || '#fffdf4')}">
                <div class="ttv-letter-card" data-font-style="${pvFont}" data-text-size="${pvSize}">
                  <span class="ttv-letter-kicker">Thư tay · ${escapeHtml(catText)}</span>
                  <h2 class="ttv-letter-title">${escapeHtml(album.title || 'Kỷ niệm')}</h2>
                  ${album.lead && album.lead !== album.title ? `<p class="ttv-letter-lead">${escapeHtml(album.lead)}</p>` : ''}
                  ${excerpt ? `<div class="ttv-letter-body">${excerpt}</div>` : ''}
                  ${album.quote ? `<blockquote class="ttv-letter-quote">“${escapeHtml(album.quote)}”</blockquote>` : ''}
                </div>
              </div>`
            }
            const safeSrc = escapeHtml(sl.src)
            const safePoster = escapeHtml(sl.poster || '')
            const safeAlt = escapeHtml(sl.alt)
            if (sl.type === 'embed') {
              return `<div class="ttv-slide is-video-slide is-embed-slide" data-album-idx="${aIdx}" data-photo-idx="${pIdx}" style="top:${topPct}%">
                ${safePoster ? `<img class="ttv-blur-bg" data-src="${safePoster}" alt="" aria-hidden="true" draggable="false" decoding="async" />` : ''}
                <div class="ttv-main-frame ttv-embed-frame" data-ttv-embed-box="${safeSrc}" data-embed-title="${safeAlt}">
                  ${safePoster ? `<img class="ttv-main-img ttv-embed-poster" data-src="${safePoster}" alt="${safeAlt}" draggable="false" decoding="async" />` : ''}
                  <button type="button" class="ttv-embed-play-btn" data-ttv-play-embed="${safeSrc}" data-embed-title="${safeAlt}" aria-label="Phát video YouTube ${safeAlt}">
                    <span class="ttv-play-circle" aria-hidden="true">▶</span>
                    <span>Phát YouTube</span>
                  </button>
                </div>
              </div>`
            }
            if (sl.type === 'video') {
              return `<div class="ttv-slide is-video-slide" data-album-idx="${aIdx}" data-photo-idx="${pIdx}" style="top:${topPct}%">
                ${safePoster ? `<img class="ttv-blur-bg" data-src="${safePoster}" alt="" aria-hidden="true" draggable="false" decoding="async" />` : ''}
                <div class="ttv-main-frame ttv-video-frame">
                  <video class="ttv-main-video" data-src="${safeSrc}"${safePoster ? ` poster="${safePoster}"` : ''} playsinline webkit-playsinline loop muted preload="metadata" aria-label="${safeAlt}"></video>
                  <button type="button" class="ttv-video-sound-btn" data-ttv-video-sound aria-label="Bật hoặc tắt tiếng video" aria-pressed="false">🔇</button>
                </div>
              </div>`
            }
            return `<div class="ttv-slide" data-album-idx="${aIdx}" data-photo-idx="${pIdx}" style="top:${topPct}%">
              <img class="ttv-blur-bg" data-src="${safeSrc}" alt="" aria-hidden="true" draggable="false" decoding="async" />
              <div class="ttv-main-frame">
                <img class="ttv-main-img" data-src="${safeSrc}" alt="${safeAlt}" draggable="false" decoding="async" />
              </div>
            </div>`
          })
          .join('')
        return `<section class="ttv-album-col" data-album-col="${aIdx}" aria-label="${escapeHtml(entry.album?.title || 'Kỷ niệm')}">
          <div class="ttv-photo-track" data-photo-track="${aIdx}">${slidesHtml}</div>
        </section>`
      })
      .join('')

    const drawerItemsHtml = preparedAlbums
      .map((entry, aIdx) => {
        const thumbHtml = entry.thumb
          ? `<img class="ttv-drawer-thumb" src="${escapeHtml(entry.thumb)}" alt="" loading="lazy" decoding="async" />`
          : `<div class="ttv-drawer-thumb" aria-hidden="true"></div>`
        return `<button type="button" class="ttv-drawer-item" data-ttv-select-album="${aIdx}">
          ${thumbHtml}
          <span class="ttv-drawer-info">
            <span class="ttv-drawer-name">${escapeHtml(entry.album?.title || 'Kỷ niệm')}</span>
            <span class="ttv-drawer-meta">${escapeHtml(getAlbumMetaSubtitle(entry))}</span>
          </span>
          <span class="ttv-drawer-badge" data-ttv-active-badge hidden>Đang xem</span>
        </button>`
      })
      .join('')

    root.innerHTML = `
      <div class="ttv-stage" data-stage>
        <div class="ttv-album-track" data-album-track>${columnsHtml}</div>
      </div>
      <div class="ttv-swipe-peek is-prev" data-peek-prev aria-hidden="true"></div>
      <div class="ttv-swipe-peek is-next" data-peek-next aria-hidden="true"></div>
      <div class="ttv-photo-dots" data-photo-dots aria-label="Thứ tự ảnh trong album"></div>
      <div class="ttv-photo-counter" data-photo-counter hidden></div>
      <button type="button" class="ttv-close-btn" data-ttv-close aria-label="Đóng trình xem">×</button>
      <div class="ttv-controls" data-ttv-controls>
        <button type="button" class="ttv-ctrl-btn" data-ttv-classic aria-label="Chuyển sang giao diện cổ điển" title="Giao diện cổ điển">
          ${ICON_CLASSIC}<span>Cổ điển</span>
        </button>
        <button type="button" class="ttv-ctrl-btn is-icon-only" data-ttv-gyro aria-label="Bật hoặc tắt hiệu ứng chiều sâu 2.5D" aria-pressed="false" title="Chiều sâu 2.5D">
          ${ICON_GYRO}
        </button>
        <button type="button" class="ttv-ctrl-btn is-icon-only" data-ttv-audio aria-label="Bật hoặc tắt âm thanh album" aria-pressed="false" title="Âm thanh album">
          ${ICON_SOUND_ON}
        </button>
      </div>
      <button type="button" class="ttv-album-pill" data-ttv-open-drawer aria-expanded="false" aria-controls="ttv-album-drawer">
        <img class="ttv-pill-thumb" data-pill-thumb alt="" />
        <span class="ttv-pill-title" data-pill-title></span>
        <span class="ttv-pill-count" data-pill-count></span>
        ${ICON_CHEVRON_DOWN}
      </button>
      <div class="ttv-drawer-backdrop" data-ttv-drawer-close></div>
      <section id="ttv-album-drawer" class="ttv-drawer" data-drawer role="dialog" aria-modal="true" aria-label="Danh sách album">
        <div class="ttv-drawer-grab" data-drawer-grab><span class="ttv-drawer-handle"></span></div>
        <div class="ttv-drawer-head">
          <h2 class="ttv-drawer-title">Chọn album (${preparedAlbums.length})</h2>
          <button type="button" class="ttv-drawer-close" data-ttv-drawer-close aria-label="Đóng danh sách album">×</button>
        </div>
        <div class="ttv-drawer-list" data-drawer-list>${drawerItemsHtml}</div>
      </section>
      <div class="ttv-story-overlay" data-story-overlay aria-hidden="true"></div>
      <div class="ttv-toast" data-ttv-toast role="status" aria-live="polite"></div>
    `

    document.body.appendChild(root)
    document.documentElement.classList.add('has-tiktok-viewer')

    const stage = root.querySelector('[data-stage]')
    const albumTrack = root.querySelector('[data-album-track]')
    const albumCols = [...root.querySelectorAll('[data-album-col]')]
    const photoTracks = [...root.querySelectorAll('[data-photo-track]')]
    const peekPrevEl = root.querySelector('[data-peek-prev]')
    const peekNextEl = root.querySelector('[data-peek-next]')
    const photoDotsEl = root.querySelector('[data-photo-dots]')
    const photoCounterEl = root.querySelector('[data-photo-counter]')
    const storyOverlayEl = root.querySelector('[data-story-overlay]')
    const toastEl = root.querySelector('[data-ttv-toast]')
    const pillBtn = root.querySelector('[data-ttv-open-drawer]')
    const pillThumb = root.querySelector('[data-pill-thumb]')
    const pillTitle = root.querySelector('[data-pill-title]')
    const pillCount = root.querySelector('[data-pill-count]')
    const drawer = root.querySelector('[data-drawer]')
    const drawerGrab = root.querySelector('[data-drawer-grab]')
    const drawerItems = [...root.querySelectorAll('[data-ttv-select-album]')]
    const gyroBtn = root.querySelector('[data-ttv-gyro]')
    const audioBtn = root.querySelector('[data-ttv-audio]')
    const classicBtn = root.querySelector('[data-ttv-classic]')
    const closeBtn = root.querySelector('[data-ttv-close]')

    const session = {
      root,
      albums,
      preparedAlbums,
      albumIndex: startAlbumIdx,
      photoIndex: startPhotoIdx,
      photoIndexByAlbum,
      drawerOpen: false,
      onClose,
      storyCtrl: null,
      effectsCtrl: null,
      controlsTimer: 0,
      toastTimer: 0,
      animEndTimer: 0,
      cleanupListeners: () => {},
    }
    active = session

    function getViewportSize() {
      return {
        vw: stage.clientWidth || window.innerWidth || 360,
        vh: stage.clientHeight || window.innerHeight || 640,
      }
    }

    function showToast(msg) {
      if (!toastEl || !msg) return
      toastEl.textContent = msg
      toastEl.classList.add('is-visible')
      if (session.toastTimer) clearTimeout(session.toastTimer)
      session.toastTimer = setTimeout(() => {
        toastEl.classList.remove('is-visible')
        session.toastTimer = 0
      }, 2400)
    }

    function getSlideEl(aIdx, pIdx) {
      const track = photoTracks[aIdx]
      if (!track) return null
      return track.querySelector(`[data-photo-idx="${pIdx}"]`)
    }

    function getActiveSlide() {
      return getSlideEl(session.albumIndex, session.photoIndex)
    }

    function markActiveClasses() {
      albumCols.forEach((col, aIdx) => {
        col.classList.toggle('is-active-col', aIdx === session.albumIndex)
      })
      root.querySelectorAll('.ttv-slide.is-active-slide').forEach((el) => {
        el.classList.remove('is-active-slide')
      })
      const curSlide = getActiveSlide()
      if (curSlide) curSlide.classList.add('is-active-slide')
    }

    function setTrackPosition(el, cssVar, px, { animate = false, durationMs = 280 } = {}) {
      if (!el) return
      if (animate) {
        el.style.setProperty('--ttv-snap-ms', `${durationMs}ms`)
        el.classList.add('is-animating')
      } else {
        el.classList.remove('is-animating')
      }
      el.style.setProperty(cssVar, `${px.toFixed(2)}px`)
    }

    function applyRestTransforms({ animateX = false, animateY = false, durationMs = 260 } = {}) {
      const { vw, vh } = getViewportSize()
      setTrackPosition(albumTrack, '--ttv-ax', -session.albumIndex * vw, {
        animate: animateX,
        durationMs,
      })
      photoTracks.forEach((track, aIdx) => {
        const pIdx = aIdx === session.albumIndex ? session.photoIndex : session.photoIndexByAlbum[aIdx] || 0
        setTrackPosition(track, '--ttv-py-track', -pIdx * vh, {
          animate: aIdx === session.albumIndex && animateY,
          durationMs,
        })
      })
    }

    function hydrateAndDecode(img, { eagerDecode = false } = {}) {
      if (!img) return
      const targetSrc = img.dataset.src || ''
      if (!targetSrc) return

      const markReady = () => img.classList.add('is-ready')
      if (img.dataset.bound !== '1') {
        img.dataset.bound = '1'
        img.addEventListener('load', markReady, { passive: true })
        img.addEventListener('error', markReady, { passive: true })
      }
      if (img.getAttribute('src') !== targetSrc) {
        img.setAttribute('src', targetSrc)
      }
      if (img.complete && img.naturalWidth > 0) {
        markReady()
      } else if (eagerDecode && typeof img.decode === 'function') {
        img.decode().then(markReady).catch(markReady)
      }
    }

    function releaseImg(img) {
      if (!img) return
      // Tuyệt đối không gọi URL.revokeObjectURL vì objectUrlCache do storage.js quản lý chung
      if (img.hasAttribute('src')) {
        img.removeAttribute('src')
        img.classList.remove('is-ready')
      }
    }

    function syncSlideVideos() {
      const curA = session.albumIndex
      const curP = session.photoIndex
      let activeHasUnmutedVideo = false
      root.querySelectorAll('.ttv-slide').forEach((slideEl) => {
        const isCurrent =
          Number(slideEl.dataset.albumIdx) === curA && Number(slideEl.dataset.photoIdx) === curP
        const video = slideEl.querySelector('.ttv-main-video')
        if (video) {
          if (isCurrent) {
            const targetSrc = video.dataset.src || ''
            if (targetSrc && video.getAttribute('src') !== targetSrc) {
              video.setAttribute('src', targetSrc)
              video.load()
            }
            if (!video.muted) activeHasUnmutedVideo = true
            video.play().catch(() => {})
          } else {
            try {
              video.pause()
            } catch {
              // ignore
            }
            video.muted = true
            const sBtn = slideEl.querySelector('[data-ttv-video-sound]')
            if (sBtn) {
              sBtn.setAttribute('aria-pressed', 'false')
              sBtn.textContent = '🔇'
            }
          }
        }
        const embedBox = slideEl.querySelector('[data-ttv-embed-box]')
        if (embedBox && !isCurrent && embedBox.classList.contains('is-playing')) {
          const rawUrl = embedBox.dataset.ttvEmbedBox || ''
          const title = embedBox.dataset.embedTitle || 'Video YouTube'
          embedBox.querySelector('iframe')?.remove()
          embedBox.classList.remove('is-playing')
          const btn = embedBox.querySelector('[data-ttv-play-embed]')
          if (!btn && rawUrl) {
            const restoreBtn = document.createElement('button')
            restoreBtn.type = 'button'
            restoreBtn.className = 'ttv-embed-play-btn'
            restoreBtn.dataset.ttvPlayEmbed = rawUrl
            restoreBtn.dataset.embedTitle = title
            restoreBtn.setAttribute('aria-label', `Phát video YouTube ${title}`)
            restoreBtn.innerHTML = '<span class="ttv-play-circle" aria-hidden="true">▶</span><span>Phát YouTube</span>'
            embedBox.appendChild(restoreBtn)
          } else if (btn) {
            btn.hidden = false
          }
        } else if (embedBox && isCurrent && embedBox.classList.contains('is-playing')) {
          activeHasUnmutedVideo = true
        }
      })
      session.effectsCtrl?.setPausedForZoom(activeHasUnmutedVideo || session.drawerOpen)
    }

    function updateLazyWindow() {
      const curA = session.albumIndex
      const curP = session.photoIndex
      for (let a = 0; a < preparedAlbums.length; a++) {
        const albumDist = Math.abs(a - curA)
        const track = photoTracks[a]
        if (!track) continue
        const slides = track.querySelectorAll('.ttv-slide')
        const anchorP = a === curA ? curP : session.photoIndexByAlbum[a] || 0
        slides.forEach((slideEl, p) => {
          const mainImg = slideEl.querySelector('.ttv-main-img')
          const blurImg = slideEl.querySelector('.ttv-blur-bg')
          const photoDist = Math.abs(p - anchorP)
          const shouldLoadMain =
            (albumDist === 0 && photoDist <= 2) || (albumDist === 1 && photoDist <= 1)
          const shouldLoadBlur =
            (albumDist === 0 && photoDist <= 1) || (albumDist === 1 && photoDist === 0)
          const eagerDecode = albumDist === 0 && photoDist <= 1

          if (shouldLoadMain) hydrateAndDecode(mainImg, { eagerDecode })
          else if (albumDist > 2 || photoDist > 4) releaseImg(mainImg)

          if (shouldLoadBlur) hydrateAndDecode(blurImg, { eagerDecode })
          else releaseImg(blurImg)
        })
      }
      syncSlideVideos()
    }

    function syncIndicatorsAndPill() {
      const entry = preparedAlbums[session.albumIndex]
      const totalPhotos = entry?.slides.length || 1
      const curP = clamp(session.photoIndex, 0, totalPhotos - 1)

      // Cập nhật Album Pill ở vùng ngón tay cái
      if (pillTitle) pillTitle.textContent = entry?.album?.title || 'Kỷ niệm'
      if (pillCount) pillCount.textContent = `(${session.albumIndex + 1}/${preparedAlbums.length})`
      if (pillThumb) {
        if (entry?.thumb) {
          if (pillThumb.getAttribute('src') !== entry.thumb) pillThumb.src = entry.thumb
          pillThumb.hidden = false
        } else {
          pillThumb.hidden = true
        }
      }

      // Cập nhật trạng thái active trong Drawer
      drawerItems.forEach((item, idx) => {
        const isCurrent = idx === session.albumIndex
        item.classList.toggle('is-active', isCurrent)
        const badge = item.querySelector('[data-ttv-active-badge]')
        if (badge) badge.hidden = !isCurrent
      })

      // Chấm dọc cạnh phải cho thứ tự ảnh trong album
      if (totalPhotos <= 1) {
        photoDotsEl.innerHTML = ''
        photoDotsEl.hidden = true
        photoCounterEl.hidden = true
        return
      }

      if (totalPhotos <= MAX_DOTS) {
        photoCounterEl.hidden = true
        photoDotsEl.hidden = false
        if (photoDotsEl.children.length !== totalPhotos) {
          photoDotsEl.innerHTML = Array.from(
            { length: totalPhotos },
            (_, i) =>
              `<button type="button" class="ttv-photo-dot" data-ttv-dot="${i}" aria-label="Ảnh ${i + 1} trên ${totalPhotos}"></button>`,
          ).join('')
        }
        Array.from(photoDotsEl.children).forEach((dot, i) => {
          dot.classList.toggle('is-active', i === curP)
        })
      } else {
        photoDotsEl.innerHTML = ''
        photoDotsEl.hidden = true
        photoCounterEl.hidden = false
        photoCounterEl.textContent = `${curP + 1} / ${totalPhotos}`
      }
    }

    function syncStoryOverlay() {
      const entry = preparedAlbums[session.albumIndex]
      if (!entry || !storyOverlayEl) return
      const sl = entry.slides[session.photoIndex] || entry.slides[0]
      const data = buildStoryData(entry.album, sl, session.photoIndex, entry.slides.length)
      storyOverlayEl.innerHTML = renderStoryOverlayContent(data)
    }

    function syncAudioForActiveAlbum() {
      const entry = preparedAlbums[session.albumIndex]
      session.effectsCtrl?.setAlbumAudio(entry?.album?.audioMedia || null)
    }

    function onPositionSettled({ albumChanged = false, photoChanged = false } = {}) {
      if (albumChanged || photoChanged) {
        session.storyCtrl?.resetZoom()
        session.effectsCtrl?.resetSlideOffset()
      }
      markActiveClasses()
      syncIndicatorsAndPill()
      syncStoryOverlay()
      updateLazyWindow()
      if (albumChanged) syncAudioForActiveAlbum()
    }

    function goToAlbum(targetA, { animate = true, durationMs = 280 } = {}) {
      const idx = clamp(targetA, 0, preparedAlbums.length - 1)
      const changed = idx !== session.albumIndex
      session.albumIndex = idx
      session.photoIndex = session.photoIndexByAlbum[idx] || 0
      applyRestTransforms({ animateX: animate, animateY: false, durationMs })
      if (changed) {
        onPositionSettled({ albumChanged: true })
      }
    }

    function goToPhoto(targetP, { animate = true, durationMs = 260 } = {}) {
      const entry = preparedAlbums[session.albumIndex]
      if (!entry) return
      const idx = clamp(targetP, 0, entry.slides.length - 1)
      const changed = idx !== session.photoIndex
      session.photoIndex = idx
      session.photoIndexByAlbum[session.albumIndex] = idx
      applyRestTransforms({ animateX: false, animateY: animate, durationMs })
      if (changed) {
        onPositionSettled({ photoChanged: true })
      }
    }

    function hideSwipePeek() {
      peekPrevEl?.classList.remove('is-visible')
      peekNextEl?.classList.remove('is-visible')
    }

    function updateSwipePeek(dx) {
      if (preparedAlbums.length <= 1 || Math.abs(dx) < 28) {
        hideSwipePeek()
        return
      }
      if (dx > 0 && session.albumIndex > 0) {
        peekPrevEl.textContent = `← ${preparedAlbums[session.albumIndex - 1].album?.title || 'Album trước'}`
        peekPrevEl.classList.add('is-visible')
        peekNextEl.classList.remove('is-visible')
      } else if (dx < 0 && session.albumIndex < preparedAlbums.length - 1) {
        peekNextEl.textContent = `${preparedAlbums[session.albumIndex + 1].album?.title || 'Album tiếp'} →`
        peekNextEl.classList.add('is-visible')
        peekPrevEl.classList.remove('is-visible')
      } else {
        hideSwipePeek()
      }
    }

    function scheduleControlsAutoHide() {
      if (session.controlsTimer) clearTimeout(session.controlsTimer)
      session.controlsTimer = setTimeout(() => {
        session.controlsTimer = 0
        if (!session.storyCtrl?.isStoryVisible) {
          root.classList.remove('is-controls-visible')
        }
      }, CONTROLS_AUTO_HIDE_MS)
    }

    function toggleControls() {
      if (session.drawerOpen) return
      const next = !root.classList.contains('is-controls-visible')
      root.classList.toggle('is-controls-visible', next)
      if (next) scheduleControlsAutoHide()
      else if (session.controlsTimer) {
        clearTimeout(session.controlsTimer)
        session.controlsTimer = 0
      }
    }

    // --- Ngăn kéo danh sách Album (Bottom Sheet Drawer) ---
    function openDrawer() {
      if (session.drawerOpen) return
      session.drawerOpen = true
      session.storyCtrl?.hideStory()
      root.classList.remove('is-controls-visible')
      root.classList.add('is-drawer-open')
      drawer?.style.setProperty('--ttv-drawer-drag', '0px')
      pillBtn?.setAttribute('aria-expanded', 'true')
      session.effectsCtrl?.setPausedForZoom(true)
      const activeItem = drawerItems[session.albumIndex]
      if (activeItem) {
        requestAnimationFrame(() => {
          activeItem.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
        })
      }
    }

    function closeDrawer() {
      if (!session.drawerOpen) return
      session.drawerOpen = false
      root.classList.remove('is-drawer-open')
      drawer?.classList.remove('is-dragging')
      drawer?.style.setProperty('--ttv-drawer-drag', '0px')
      pillBtn?.setAttribute('aria-expanded', 'false')
      if (!session.storyCtrl?.isZoomed) {
        session.effectsCtrl?.setPausedForZoom(false)
      }
    }

    // Kéo thanh nắm xuống để đóng Bottom Sheet
    let drawerDragStartY = 0
    let drawerDragging = false
    let drawerDragDelta = 0
    let drawerLastY = 0
    let drawerLastTime = 0
    let drawerVelY = 0

    function onDrawerGrabStart(e) {
      if (!session.drawerOpen || e.touches.length !== 1) return
      drawerDragging = true
      drawerDragStartY = e.touches[0].clientY
      drawerLastY = drawerDragStartY
      drawerLastTime = performance.now()
      drawerVelY = 0
      drawerDragDelta = 0
      drawer?.classList.add('is-dragging')
    }

    function onDrawerGrabMove(e) {
      if (!drawerDragging || e.touches.length !== 1) return
      if (e.cancelable) e.preventDefault()
      const y = e.touches[0].clientY
      const now = performance.now()
      const dt = now - drawerLastTime
      if (dt >= 6) {
        drawerVelY = (y - drawerLastY) / dt
        drawerLastY = y
        drawerLastTime = now
      }
      drawerDragDelta = Math.max(0, y - drawerDragStartY)
      drawer?.style.setProperty('--ttv-drawer-drag', `${drawerDragDelta.toFixed(1)}px`)
    }

    function onDrawerGrabEnd() {
      if (!drawerDragging) return
      drawerDragging = false
      drawer?.classList.remove('is-dragging')
      if (drawerDragDelta > DRAWER_CLOSE_DRAG_PX || drawerVelY > 0.45) {
        closeDrawer()
      } else {
        drawer?.style.setProperty('--ttv-drawer-drag', '0px')
      }
    }

    // --- Engine kéo vật lý 1:1 theo ngón tay (Dọc = Ảnh, Ngang = Album) ---
    let dragging = false
    let dragAxis = ''
    let startX = 0
    let startY = 0
    let lastX = 0
    let lastY = 0
    let lastTime = 0
    let velX = 0
    let velY = 0
    let curDx = 0
    let curDy = 0

    function cancelDrag() {
      dragging = false
      dragAxis = ''
      curDx = 0
      curDy = 0
      root.classList.remove('is-dragging-x', 'is-dragging-y')
      hideSwipePeek()
    }

    function onStageTouchStart(e) {
      if (session.drawerOpen || e.touches.length !== 1) {
        cancelDrag()
        return
      }
      if (session.storyCtrl?.isZoomed) {
        cancelDrag()
        return
      }
      const t = e.touches[0]
      if (e.cancelable && (t.clientX <= EDGE_GUARD_PX || t.clientX >= window.innerWidth - EDGE_GUARD_PX)) {
        e.preventDefault()
      }
      // Bắt kịp slide ngay giữa lúc đang trượt (giống TikTok)
      albumTrack.classList.remove('is-animating')
      photoTracks[session.albumIndex]?.classList.remove('is-animating')

      dragging = true
      dragAxis = ''
      startX = t.clientX
      startY = t.clientY
      lastX = t.clientX
      lastY = t.clientY
      lastTime = performance.now()
      velX = 0
      velY = 0
      curDx = 0
      curDy = 0
    }

    function onStageTouchMove(e) {
      if (!dragging || session.drawerOpen || e.touches.length !== 1 || session.storyCtrl?.isZoomed) {
        if (dragging) cancelDrag()
        return
      }
      const t = e.touches[0]
      const rawDx = t.clientX - startX
      const rawDy = t.clientY - startY

      if (!dragAxis) {
        if (Math.abs(rawDx) < AXIS_LOCK_PX && Math.abs(rawDy) < AXIS_LOCK_PX) return
        dragAxis = Math.abs(rawDx) > Math.abs(rawDy) * 1.15 ? 'x' : 'y'
        root.classList.toggle('is-dragging-x', dragAxis === 'x')
        root.classList.toggle('is-dragging-y', dragAxis === 'y')
      }

      if (e.cancelable) e.preventDefault()

      const now = performance.now()
      const dt = now - lastTime
      if (dt >= 6) {
        velX = (t.clientX - lastX) / dt
        velY = (t.clientY - lastY) / dt
        lastX = t.clientX
        lastY = t.clientY
        lastTime = now
      }

      const { vw, vh } = getViewportSize()
      if (dragAxis === 'y') {
        const maxP = preparedAlbums[session.albumIndex].slides.length - 1
        const atTop = session.photoIndex === 0 && rawDy > 0
        const atBottom = session.photoIndex >= maxP && rawDy < 0
        curDy = atTop || atBottom ? rawDy * RUBBER_BAND_FACTOR : rawDy
        setTrackPosition(photoTracks[session.albumIndex], '--ttv-py-track', -session.photoIndex * vh + curDy, {
          animate: false,
        })
      } else {
        const maxA = preparedAlbums.length - 1
        const atStart = session.albumIndex === 0 && rawDx > 0
        const atEnd = session.albumIndex >= maxA && rawDx < 0
        curDx = atStart || atEnd ? rawDx * RUBBER_BAND_FACTOR : rawDx
        setTrackPosition(albumTrack, '--ttv-ax', -session.albumIndex * vw + curDx, {
          animate: false,
        })
        updateSwipePeek(rawDx)
      }
    }

    function onStageTouchEnd() {
      if (!dragging) return
      const axis = dragAxis
      const dx = curDx
      const dy = curDy
      const vx = velX
      const vy = velY
      cancelDrag()
      if (!axis) return

      const { vw, vh } = getViewportSize()
      if (axis === 'y') {
        const maxP = preparedAlbums[session.albumIndex].slides.length - 1
        let targetP = session.photoIndex
        if ((vy < -FLICK_VELOCITY_PX_MS || dy < -vh * SNAP_DISTANCE_RATIO) && session.photoIndex < maxP) {
          targetP = session.photoIndex + 1
        } else if ((vy > FLICK_VELOCITY_PX_MS || dy > vh * SNAP_DISTANCE_RATIO) && session.photoIndex > 0) {
          targetP = session.photoIndex - 1
        }
        const remaining = targetP * vh - (session.photoIndex * vh - dy)
        const durationMs = computeSnapDurationMs(remaining, vh, vy)
        goToPhoto(targetP, { animate: true, durationMs })
      } else {
        const maxA = preparedAlbums.length - 1
        let targetA = session.albumIndex
        if ((vx < -FLICK_VELOCITY_PX_MS || dx < -vw * SNAP_DISTANCE_RATIO) && session.albumIndex < maxA) {
          targetA = session.albumIndex + 1
        } else if ((vx > FLICK_VELOCITY_PX_MS || dx > vw * SNAP_DISTANCE_RATIO) && session.albumIndex > 0) {
          targetA = session.albumIndex - 1
        }
        const remaining = targetA * vw - (session.albumIndex * vw - dx)
        const durationMs = computeSnapDurationMs(remaining, vw, vx)
        goToAlbum(targetA, { animate: true, durationMs })
      }
    }

    function onResize() {
      applyRestTransforms({ animateX: false, animateY: false })
    }

    function onRootClick(e) {
      if (e.target.closest('[data-ttv-open-drawer]')) {
        openDrawer()
        return
      }
      if (e.target.closest('[data-ttv-drawer-close]')) {
        closeDrawer()
        return
      }
      const selectAlbumBtn = e.target.closest('[data-ttv-select-album]')
      if (selectAlbumBtn) {
        const targetIdx = Number(selectAlbumBtn.dataset.ttvSelectAlbum)
        closeDrawer()
        goToAlbum(targetIdx, { animate: true, durationMs: 280 })
        return
      }
      const dotBtn = e.target.closest('[data-ttv-dot]')
      if (dotBtn) {
        goToPhoto(Number(dotBtn.dataset.ttvDot))
        return
      }
      if (e.target.closest('[data-ttv-close]')) {
        close()
        return
      }
      if (e.target.closest('[data-ttv-classic]')) {
        const curAlbum = albums[session.albumIndex] || null
        const curPhoto = session.photoIndex
        const curAlbumIdx = session.albumIndex
        setPreferredMode('classic')
        close({ immediate: true })
        if (typeof onSwitchToClassic === 'function') {
          onSwitchToClassic({
            album: curAlbum,
            albumIndex: curAlbumIdx,
            photoIndex: curPhoto,
          })
        }
        return
      }
      if (e.target.closest('[data-ttv-gyro]')) {
        // Gọi trực tiếp trong click handler để Safari iOS cho phép requestPermission()
        session.effectsCtrl?.toggleGyro()
        scheduleControlsAutoHide()
        return
      }
      const soundBtn = e.target.closest('[data-ttv-video-sound]')
      if (soundBtn) {
        e.stopPropagation()
        const video = soundBtn.closest('.ttv-video-frame')?.querySelector('.ttv-main-video')
        if (video) {
          const nextMuted = !video.muted
          video.muted = nextMuted
          soundBtn.setAttribute('aria-pressed', nextMuted ? 'false' : 'true')
          soundBtn.textContent = nextMuted ? '🔇' : '🔊'
          if (!nextMuted) {
            session.effectsCtrl?.setPausedForZoom(true)
            video.play().catch(() => {})
          } else {
            session.effectsCtrl?.setPausedForZoom(session.drawerOpen)
          }
        }
        return
      }
      const embedPlayBtn = e.target.closest('[data-ttv-play-embed]')
      if (embedPlayBtn) {
        e.stopPropagation()
        const embedSrc = buildYouTubeEmbedUrl(embedPlayBtn.dataset.ttvPlayEmbed, { autoplay: true })
        const box = embedPlayBtn.closest('[data-ttv-embed-box]')
        if (embedSrc && box) {
          session.effectsCtrl?.setPausedForZoom(true)
          const iframe = document.createElement('iframe')
          iframe.src = embedSrc
          iframe.title = embedPlayBtn.dataset.embedTitle || 'Video YouTube'
          iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
          iframe.allowFullscreen = true
          iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin')
          box.classList.add('is-playing')
          embedPlayBtn.remove()
          box.appendChild(iframe)
        }
        return
      }
      if (e.target.closest('[data-ttv-audio]')) {
        session.effectsCtrl?.toggleMute()
        scheduleControlsAutoHide()
      }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (session.drawerOpen) closeDrawer()
        else close()
      } else if (session.drawerOpen) {
        return
      } else if (e.key === 'ArrowRight') {
        goToAlbum(session.albumIndex + 1)
      } else if (e.key === 'ArrowLeft') {
        goToAlbum(session.albumIndex - 1)
      } else if (e.key === 'ArrowDown') {
        goToPhoto(session.photoIndex + 1)
      } else if (e.key === 'ArrowUp') {
        goToPhoto(session.photoIndex - 1)
      }
    }

    // --- Khởi tạo controller Story & Effects ---
    session.storyCtrl = createStoryController({
      root,
      getActiveSlide,
      onStoryChange: (visible) => {
        if (visible && session.controlsTimer) {
          clearTimeout(session.controlsTimer)
          session.controlsTimer = 0
        }
      },
      onControlsToggle: toggleControls,
      onZoomChange: (zoomed) => {
        if (zoomed) cancelDrag()
        session.effectsCtrl?.setPausedForZoom(zoomed || session.drawerOpen)
      },
    })

    session.effectsCtrl = createEffectsController({
      context,
      getActiveSlide,
      onGyroChange: ({ enabled, supported }) => {
        root.classList.toggle('is-gyro-active', Boolean(enabled))
        if (!gyroBtn) return
        gyroBtn.hidden = !supported
        gyroBtn.classList.toggle('is-active', enabled)
        gyroBtn.setAttribute('aria-pressed', String(enabled))
      },
      onAudioChange: ({ muted, blocked, hasTrack }) => {
        if (!audioBtn) return
        audioBtn.innerHTML = muted ? ICON_SOUND_OFF : ICON_SOUND_ON
        audioBtn.classList.toggle('is-active', !muted && hasTrack && !blocked)
        audioBtn.classList.toggle('is-attention', blocked && !muted && hasTrack)
        audioBtn.setAttribute('aria-pressed', String(!muted))
        audioBtn.hidden = !hasTrack
      },
      onNotify: showToast,
    })

    // Gắn toàn bộ listener
    root.addEventListener('click', onRootClick)
    stage.addEventListener('touchstart', onStageTouchStart, { passive: false })
    stage.addEventListener('touchmove', onStageTouchMove, { passive: false })
    stage.addEventListener('touchend', onStageTouchEnd, { passive: true })
    stage.addEventListener('touchcancel', onStageTouchEnd, { passive: true })
    drawerGrab?.addEventListener('touchstart', onDrawerGrabStart, { passive: true })
    drawerGrab?.addEventListener('touchmove', onDrawerGrabMove, { passive: false })
    drawerGrab?.addEventListener('touchend', onDrawerGrabEnd, { passive: true })
    drawerGrab?.addEventListener('touchcancel', onDrawerGrabEnd, { passive: true })
    window.addEventListener('resize', onResize, { passive: true })
    window.addEventListener('keydown', onKeyDown)

    session.cleanupListeners = () => {
      root.removeEventListener('click', onRootClick)
      stage.removeEventListener('touchstart', onStageTouchStart)
      stage.removeEventListener('touchmove', onStageTouchMove)
      stage.removeEventListener('touchend', onStageTouchEnd)
      stage.removeEventListener('touchcancel', onStageTouchEnd)
      drawerGrab?.removeEventListener('touchstart', onDrawerGrabStart)
      drawerGrab?.removeEventListener('touchmove', onDrawerGrabMove)
      drawerGrab?.removeEventListener('touchend', onDrawerGrabEnd)
      drawerGrab?.removeEventListener('touchcancel', onDrawerGrabEnd)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('keydown', onKeyDown)
    }

    // Đặt vị trí ban đầu tức thì, pre-decode ảnh kế & mở viewer
    applyRestTransforms({ animateX: false, animateY: false })
    onPositionSettled({ albumChanged: true })
    requestAnimationFrame(() => {
      root.classList.add('is-open')
    })

    if (classicBtn && typeof onSwitchToClassic !== 'function') {
      classicBtn.hidden = true
    }

    closeBtn?.focus({ preventScroll: true })
    return true
  }

  return {
    open,
    close,
    isOpen: () => Boolean(active),
    getPreferredMode,
    setPreferredMode,
    VIEWER_MODE_KEY,
  }
}

export function init(context) {
  return createViewer(context)
}
