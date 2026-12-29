// Khung xem album vuốt 2 chiều toàn màn hình (TikTok × Stories).
// - Trục Ngang: chuyển Album
// - Trục Dọc: chuyển Ảnh trong Album
// - Tích hợp tiktok-story.js (ký ức ẩn + pinch-to-zoom) và tiktok-effects.js (2.5D + âm thanh)

import { escapeHtml, sanitizeUrl } from '../../core/dom.js'
import { createEffectsController } from './tiktok-effects.js'
import {
  buildStoryData,
  createStoryController,
  renderStoryOverlayContent,
} from './tiktok-story.js'

export const VIEWER_MODE_KEY = 'lkn_viewer_mode'

const EDGE_GUARD_PX = 24
const AXIS_LOCK_THRESHOLD_PX = 8
const MAX_DOTS = 16
const CONTROLS_AUTO_HIDE_MS = 4500

const ICON_CLASSIC = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 15l5-5 4 4 3-3 6 6"/></svg>`
const ICON_GYRO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9"/><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-24 12 12)"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/></svg>`
const ICON_SOUND_ON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.2a9.5 9.5 0 0 1 0 13.6"/></svg>`
const ICON_SOUND_OFF = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M22 9l-6 6"/><path d="M16 9l6 6"/></svg>`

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
    const src = cleanMediaSrc(item?.src)
    if (!src || seen.has(src)) return
    seen.add(src)
    slides.push({
      src,
      alt: String(item?.alt || item?.caption || album?.title || 'Ảnh kỷ niệm').trim(),
      caption: String(item?.caption || '').trim(),
      credit: String(item?.credit || '').trim(),
    })
  }

  for (const ph of rawGallery) {
    if (ph && typeof ph === 'object') pushSlide(ph)
  }

  const coverSrc = cleanMediaSrc(album?.cover)
  if (coverSrc && !seen.has(coverSrc)) {
    slides.unshift({
      src: coverSrc,
      alt: String(album?.alt || album?.title || 'Ảnh bìa').trim(),
      caption: '',
      credit: '',
    })
  }

  if (!slides.length) {
    slides.push({
      src: '',
      alt: String(album?.title || 'Kỷ niệm'),
      caption: '',
      credit: '',
    })
  }

  return slides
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
    if (session.albumScrollRaf) {
      cancelAnimationFrame(session.albumScrollRaf)
      session.albumScrollRaf = 0
    }
    if (session.photoScrollRaf) {
      cancelAnimationFrame(session.photoScrollRaf)
      session.photoScrollRaf = 0
    }
    if (session.closeTimer) {
      clearTimeout(session.closeTimer)
      session.closeTimer = 0
    }

    session.storyCtrl?.destroy()
    session.effectsCtrl?.destroy()
    session.cleanupListeners()
    document.documentElement.classList.remove('has-tiktok-viewer')

    const { root } = session
    root.classList.remove('is-open', 'is-story-visible', 'is-controls-visible', 'is-zoomed')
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

    const preparedAlbums = albums.map((album) => ({
      album,
      slides: buildAlbumSlides(album),
    }))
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

    const albumBarsHtml =
      preparedAlbums.length > 1
        ? preparedAlbums
            .map(
              (entry, idx) =>
                `<button type="button" class="ttv-album-bar" data-ttv-album="${idx}" aria-label="Album ${idx + 1}: ${escapeHtml(entry.album?.title || 'Kỷ niệm')}"></button>`,
            )
            .join('')
        : `<button type="button" class="ttv-album-bar is-active" data-ttv-album="0" aria-label="${escapeHtml(preparedAlbums[0].album?.title || 'Album')}"></button>`

    const columnsHtml = preparedAlbums
      .map((entry, aIdx) => {
        const slidesHtml = entry.slides
          .map((sl, pIdx) => {
            if (!sl.src) {
              return `<div class="ttv-slide" data-album-idx="${aIdx}" data-photo-idx="${pIdx}"><div class="ttv-slide-fallback">Album chưa có ảnh hiển thị</div></div>`
            }
            const safeSrc = escapeHtml(sl.src)
            const safeAlt = escapeHtml(sl.alt)
            return `<div class="ttv-slide" data-album-idx="${aIdx}" data-photo-idx="${pIdx}">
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

    root.innerHTML = `
      <div class="ttv-album-track" data-album-track>${columnsHtml}</div>
      <div class="ttv-album-bars" data-album-bars aria-label="Danh sách album">${albumBarsHtml}</div>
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
      <div class="ttv-story-overlay" data-story-overlay aria-hidden="true"></div>
      <div class="ttv-toast" data-ttv-toast role="status" aria-live="polite"></div>
    `

    document.body.appendChild(root)
    document.documentElement.classList.add('has-tiktok-viewer')

    const albumTrack = root.querySelector('[data-album-track]')
    const photoTracks = [...root.querySelectorAll('[data-photo-track]')]
    const albumBarBtns = [...root.querySelectorAll('[data-ttv-album]')]
    const photoDotsEl = root.querySelector('[data-photo-dots]')
    const photoCounterEl = root.querySelector('[data-photo-counter]')
    const storyOverlayEl = root.querySelector('[data-story-overlay]')
    const toastEl = root.querySelector('[data-ttv-toast]')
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
      onClose,
      storyCtrl: null,
      effectsCtrl: null,
      controlsTimer: 0,
      toastTimer: 0,
      albumScrollRaf: 0,
      photoScrollRaf: 0,
      closeTimer: 0,
      cleanupListeners: () => {},
    }
    active = session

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

    function setImgReadyListeners(img) {
      if (img.dataset.bound === '1') return
      img.dataset.bound = '1'
      const mark = () => img.classList.add('is-ready')
      img.addEventListener('load', mark, { passive: true })
      img.addEventListener('error', mark, { passive: true })
    }

    function hydrateImg(img) {
      if (!img) return
      const targetSrc = img.dataset.src || ''
      if (!targetSrc) return
      setImgReadyListeners(img)
      if (img.getAttribute('src') !== targetSrc) {
        img.setAttribute('src', targetSrc)
      }
      if (img.complete && img.naturalWidth > 0) {
        img.classList.add('is-ready')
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
            (albumDist === 0 && photoDist <= 2) || (albumDist === 1 && photoDist === 0)

          if (shouldLoadMain) hydrateImg(mainImg)
          else if (albumDist > 2 || photoDist > 4) releaseImg(mainImg)

          if (shouldLoadBlur) hydrateImg(blurImg)
          else releaseImg(blurImg)
        })
      }
    }

    function syncIndicators() {
      albumBarBtns.forEach((btn, idx) => {
        btn.classList.toggle('is-active', idx === session.albumIndex)
        btn.classList.toggle('is-passed', idx < session.albumIndex)
      })

      const entry = preparedAlbums[session.albumIndex]
      const total = entry?.slides.length || 1
      const curP = clamp(session.photoIndex, 0, total - 1)

      if (total <= 1) {
        photoDotsEl.innerHTML = ''
        photoDotsEl.hidden = true
        photoCounterEl.hidden = true
        return
      }

      if (total <= MAX_DOTS) {
        photoCounterEl.hidden = true
        photoDotsEl.hidden = false
        if (photoDotsEl.children.length !== total) {
          photoDotsEl.innerHTML = Array.from(
            { length: total },
            (_, i) =>
              `<button type="button" class="ttv-photo-dot" data-ttv-dot="${i}" aria-label="Ảnh ${i + 1} trên ${total}"></button>`,
          ).join('')
        }
        Array.from(photoDotsEl.children).forEach((dot, i) => {
          dot.classList.toggle('is-active', i === curP)
        })
      } else {
        photoDotsEl.innerHTML = ''
        photoDotsEl.hidden = true
        photoCounterEl.hidden = false
        photoCounterEl.textContent = `${curP + 1} / ${total}`
      }
    }

    function syncStoryOverlay() {
      const entry = preparedAlbums[session.albumIndex]
      if (!entry || !storyOverlayEl) return
      const sl = entry.slides[session.photoIndex] || entry.slides[0]
      const data = buildStoryData(entry.album, sl, session.photoIndex, entry.slides.length)
      storyOverlayEl.innerHTML = renderStoryOverlayContent(data)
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
      const next = !root.classList.contains('is-controls-visible')
      root.classList.toggle('is-controls-visible', next)
      if (next) scheduleControlsAutoHide()
      else if (session.controlsTimer) {
        clearTimeout(session.controlsTimer)
        session.controlsTimer = 0
      }
    }

    function syncAudioForActiveAlbum() {
      const entry = preparedAlbums[session.albumIndex]
      session.effectsCtrl?.setAlbumAudio(entry?.album?.audioMedia || null)
    }

    function onActivePositionChange({ albumChanged = false, photoChanged = false } = {}) {
      if (albumChanged || photoChanged) {
        session.storyCtrl?.resetZoom()
        session.effectsCtrl?.resetSlideOffset()
      }
      syncIndicators()
      syncStoryOverlay()
      updateLazyWindow()
      if (albumChanged) {
        syncAudioForActiveAlbum()
      }
    }

    // --- Khóa trục chống kéo chéo & chặn xung đột Back mép màn hình ---
    let axisStartX = 0
    let axisStartY = 0
    let axisLock = ''

    function releaseAxisLock() {
      axisLock = ''
      albumTrack.classList.remove('is-lock-y')
      for (const pt of photoTracks) pt.classList.remove('is-lock-x')
    }

    function setZoomScrollLock(zoomed) {
      albumTrack.classList.toggle('is-zoomed', zoomed)
      for (const pt of photoTracks) pt.classList.toggle('is-zoomed', zoomed)
      session.effectsCtrl?.setPausedForZoom(zoomed)
    }

    function onAxisTouchStart(e) {
      if (e.touches.length !== 1) {
        releaseAxisLock()
        return
      }
      const t = e.touches[0]
      const onControl = Boolean(
        e.target.closest?.('button, a, .ttv-album-bars, .ttv-photo-dots, .ttv-controls, .ttv-close-btn'),
      )
      // Giảm kích hoạt Back trình duyệt khi vuốt từ sát mép trái/phải
      if (!onControl && e.cancelable && (t.clientX <= EDGE_GUARD_PX || t.clientX >= window.innerWidth - EDGE_GUARD_PX)) {
        e.preventDefault()
      }
      axisStartX = t.clientX
      axisStartY = t.clientY
      axisLock = ''
    }

    function onAxisTouchMove(e) {
      if (e.touches.length !== 1 || session.storyCtrl?.isZoomed) return
      if (axisLock) return
      const dx = Math.abs(e.touches[0].clientX - axisStartX)
      const dy = Math.abs(e.touches[0].clientY - axisStartY)
      if (dx < AXIS_LOCK_THRESHOLD_PX && dy < AXIS_LOCK_THRESHOLD_PX) return
      if (dx > dy * 1.15) {
        axisLock = 'x'
        photoTracks[session.albumIndex]?.classList.add('is-lock-x')
      } else if (dy > dx * 1.15) {
        axisLock = 'y'
        albumTrack.classList.add('is-lock-y')
      }
    }

    function onAlbumTrackScroll() {
      if (session.albumScrollRaf) return
      session.albumScrollRaf = requestAnimationFrame(() => {
        session.albumScrollRaf = 0
        const w = albumTrack.clientWidth || window.innerWidth || 1
        const nextA = clamp(Math.round(albumTrack.scrollLeft / w), 0, preparedAlbums.length - 1)
        if (nextA !== session.albumIndex) {
          session.albumIndex = nextA
          session.photoIndex = session.photoIndexByAlbum[nextA] || 0
          onActivePositionChange({ albumChanged: true })
        }
      })
    }

    const photoScrollHandlers = photoTracks.map((track, aIdx) => () => {
      if (aIdx !== session.albumIndex || session.photoScrollRaf) return
      session.photoScrollRaf = requestAnimationFrame(() => {
        session.photoScrollRaf = 0
        const h = track.clientHeight || window.innerHeight || 1
        const maxP = preparedAlbums[aIdx].slides.length - 1
        const nextP = clamp(Math.round(track.scrollTop / h), 0, Math.max(0, maxP))
        if (nextP !== session.photoIndex) {
          session.photoIndex = nextP
          session.photoIndexByAlbum[aIdx] = nextP
          onActivePositionChange({ photoChanged: true })
        }
      })
    })

    function scrollToAlbum(targetA, behavior = 'smooth') {
      const idx = clamp(targetA, 0, preparedAlbums.length - 1)
      const w = albumTrack.clientWidth || window.innerWidth || 1
      albumTrack.scrollTo({ left: idx * w, behavior })
      if (behavior === 'instant') {
        session.albumIndex = idx
        session.photoIndex = session.photoIndexByAlbum[idx] || 0
        onActivePositionChange({ albumChanged: true })
      }
    }

    function scrollToPhoto(targetP, behavior = 'smooth') {
      const track = photoTracks[session.albumIndex]
      const entry = preparedAlbums[session.albumIndex]
      if (!track || !entry) return
      const idx = clamp(targetP, 0, entry.slides.length - 1)
      const h = track.clientHeight || window.innerHeight || 1
      track.scrollTo({ top: idx * h, behavior })
      if (behavior === 'instant') {
        session.photoIndex = idx
        session.photoIndexByAlbum[session.albumIndex] = idx
        onActivePositionChange({ photoChanged: true })
      }
    }

    function onRootClick(e) {
      const albumBtn = e.target.closest('[data-ttv-album]')
      if (albumBtn) {
        scrollToAlbum(Number(albumBtn.dataset.ttvAlbum))
        return
      }
      const dotBtn = e.target.closest('[data-ttv-dot]')
      if (dotBtn) {
        scrollToPhoto(Number(dotBtn.dataset.ttvDot))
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
      if (e.target.closest('[data-ttv-audio]')) {
        session.effectsCtrl?.toggleMute()
        scheduleControlsAutoHide()
      }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      } else if (e.key === 'ArrowRight') {
        scrollToAlbum(session.albumIndex + 1)
      } else if (e.key === 'ArrowLeft') {
        scrollToAlbum(session.albumIndex - 1)
      } else if (e.key === 'ArrowDown') {
        scrollToPhoto(session.photoIndex + 1)
      } else if (e.key === 'ArrowUp') {
        scrollToPhoto(session.photoIndex - 1)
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
      onZoomChange: setZoomScrollLock,
    })

    session.effectsCtrl = createEffectsController({
      context,
      getActiveSlide,
      onGyroChange: ({ enabled, supported }) => {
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
    albumTrack.addEventListener('scroll', onAlbumTrackScroll, { passive: true })
    albumTrack.addEventListener('touchstart', onAxisTouchStart, { passive: false })
    albumTrack.addEventListener('touchmove', onAxisTouchMove, { passive: true })
    albumTrack.addEventListener('touchend', releaseAxisLock, { passive: true })
    albumTrack.addEventListener('touchcancel', releaseAxisLock, { passive: true })
    photoTracks.forEach((tr, i) => tr.addEventListener('scroll', photoScrollHandlers[i], { passive: true }))
    window.addEventListener('keydown', onKeyDown)

    session.cleanupListeners = () => {
      root.removeEventListener('click', onRootClick)
      albumTrack.removeEventListener('scroll', onAlbumTrackScroll)
      albumTrack.removeEventListener('touchstart', onAxisTouchStart)
      albumTrack.removeEventListener('touchmove', onAxisTouchMove)
      albumTrack.removeEventListener('touchend', releaseAxisLock)
      albumTrack.removeEventListener('touchcancel', releaseAxisLock)
      photoTracks.forEach((tr, i) => tr.removeEventListener('scroll', photoScrollHandlers[i]))
      window.removeEventListener('keydown', onKeyDown)
    }

    // Đặt vị trí ban đầu tức thì, đồng bộ chỉ báo & mở hiệu ứng hiển thị
    requestAnimationFrame(() => {
      const w = albumTrack.clientWidth || window.innerWidth || 1
      albumTrack.scrollLeft = startAlbumIdx * w
      const activeTrack = photoTracks[startAlbumIdx]
      if (activeTrack) {
        const h = activeTrack.clientHeight || window.innerHeight || 1
        activeTrack.scrollTop = startPhotoIdx * h
      }
      onActivePositionChange({ albumChanged: true })
      root.classList.add('is-open')
    })

    // Cất nút classic nếu caller không truyền handler? Vẫn giữ hiển thị nếu có onSwitchToClassic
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
