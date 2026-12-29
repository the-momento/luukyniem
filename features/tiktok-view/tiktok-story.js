// Quản lý nội dung ký ức ẩn/hiện (Long Press > 250ms), lọc trùng dữ liệu chữ
// giữa cấp Album/Ảnh, chặn menu lưu ảnh và phóng to Pinch-to-zoom 2 ngón.

import { escapeHtml } from '../../core/dom.js'

const LONG_PRESS_MS = 250
const MOVE_CANCEL_PX = 8
const DOUBLE_TAP_MS = 280
const DOUBLE_TAP_DIST_PX = 30
const MIN_ZOOM = 1
const MAX_ZOOM = 4
const ZOOM_SNAP_RESET = 1.15
const DOUBLE_TAP_ZOOM = 2.2

const CATEGORY_LABELS = {
  solo: 'Bản thân',
  couple: 'Cặp đôi',
  family: 'Gia đình',
  friends: 'Bạn bè',
  pets: 'Thú cưng',
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val))
}

function normalizeText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function formatDateVi(rawDate) {
  const clean = normalizeText(rawDate)
  if (!clean) return ''
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean)
  if (isoMatch) return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`
  return clean
}

function touchDistance(t1, t2) {
  const dx = t1.clientX - t2.clientX
  const dy = t1.clientY - t2.clientY
  return Math.hypot(dx, dy)
}

function touchMidpoint(t1, t2) {
  return {
    x: (t1.clientX + t2.clientX) / 2,
    y: (t1.clientY + t2.clientY) / 2,
  }
}

/**
 * Lọc trùng dữ liệu chữ giữa cấp Album và từng bức ảnh.
 * @param {object} album
 * @param {object} photo
 * @param {number} photoIndex
 * @param {number} totalPhotos
 */
export function buildStoryData(album = {}, photo = {}, photoIndex = 0, totalPhotos = 1) {
  const title = normalizeText(album.title) || 'Kỷ niệm'
  const titleLower = title.toLowerCase()

  const categoryLabel =
    normalizeText(album.categoryLabel) || CATEGORY_LABELS[album.category] || ''
  const ownerDisplay = normalizeText(album.ownerDisplay)
  const dateLabel = formatDateVi(album.date)
  const location = normalizeText(album.location)
  const metaParts = [dateLabel, location].filter(Boolean)
  const meta = metaParts.join(' · ')

  // Chú thích cấp ảnh: bỏ qua nếu rỗng hoặc trùng nguyên tên Album
  let caption = normalizeText(photo?.caption)
  if (caption && caption.toLowerCase() === titleLower) {
    caption = ''
  }

  // Nguồn ảnh (credit): bỏ qua nếu caption đã ghép sẵn (tránh lặp "(từ X)")
  let credit = normalizeText(photo?.credit)
  if (credit && caption && caption.toLowerCase().includes(credit.toLowerCase())) {
    credit = ''
  }

  // Nội dung cấp Album: chỉ chọn 1 trong 2 (ưu tiên lead gọn, fallback story)
  const lead = normalizeText(album.lead)
  const story = normalizeText(album.story)
  const body = lead || story

  // Trích dẫn: chỉ hiện ở ảnh đầu hoặc ảnh cuối (hoặc album 1 ảnh) để đỡ rối mắt
  const rawQuote = normalizeText(album.quote)
  const showQuoteHere =
    Boolean(rawQuote) &&
    (totalPhotos <= 1 || photoIndex === 0 || photoIndex === totalPhotos - 1) &&
    (!body || !body.toLowerCase().includes(rawQuote.toLowerCase()))
  const quote = showQuoteHere ? rawQuote : ''

  return {
    title,
    categoryLabel,
    ownerDisplay,
    meta,
    caption,
    credit,
    body,
    quote,
  }
}

/**
 * Tạo HTML an toàn cho lớp phủ ký ức `.ttv-story-overlay`.
 * @param {ReturnType<typeof buildStoryData>} data
 */
export function renderStoryOverlayContent(data) {
  if (!data) return ''
  const eyebrowParts = []
  if (data.categoryLabel) {
    eyebrowParts.push(`<span class="ttv-story-badge">${escapeHtml(data.categoryLabel)}</span>`)
  }
  if (data.ownerDisplay) {
    eyebrowParts.push(`<span>${escapeHtml(data.ownerDisplay)}</span>`)
  }

  const topHtml = [
    eyebrowParts.length ? `<div class="ttv-story-eyebrow">${eyebrowParts.join('')}</div>` : '',
    data.title ? `<h2 class="ttv-story-title">${escapeHtml(data.title)}</h2>` : '',
    data.meta ? `<p class="ttv-story-meta">${escapeHtml(data.meta)}</p>` : '',
  ]
    .filter(Boolean)
    .join('')

  const bottomHtml = [
    data.caption ? `<p class="ttv-story-caption">${escapeHtml(data.caption)}</p>` : '',
    data.credit ? `<p class="ttv-story-credit">Ảnh: ${escapeHtml(data.credit)}</p>` : '',
    data.body ? `<p class="ttv-story-lead">${escapeHtml(data.body)}</p>` : '',
    data.quote ? `<p class="ttv-story-quote">“${escapeHtml(data.quote)}”</p>` : '',
  ]
    .filter(Boolean)
    .join('')

  return `<div class="ttv-story-top">${topHtml}</div><div class="ttv-story-bottom">${bottomHtml}</div>`
}

function isInteractiveTarget(target) {
  return Boolean(
    target &&
      typeof target.closest === 'function' &&
      target.closest('button, a, input, select, textarea, .ttv-album-bars, .ttv-album-pill, .ttv-drawer, .ttv-drawer-backdrop, .ttv-photo-dots, .ttv-controls, .ttv-close-btn'),
  )
}

/**
 * Điều khiển Long Press (Invisible Storytelling), Tap ngắn và Pinch-to-zoom 2 ngón.
 * @param {object} options
 * @param {HTMLElement} options.root
 * @param {() => HTMLElement | null} options.getActiveSlide
 * @param {(visible: boolean) => void} [options.onStoryChange]
 * @param {() => void} [options.onControlsToggle]
 * @param {(zoomed: boolean) => void} [options.onZoomChange]
 */
export function createStoryController({
  root,
  getActiveSlide,
  onStoryChange,
  onControlsToggle,
  onZoomChange,
}) {
  let destroyed = false
  let longPressTimer = 0
  let singleTapTimer = 0
  let storyVisible = false
  let isZoomed = false
  let activeZoomSlide = null

  // Trạng thái zoom/pan hiện tại
  let zoomScale = 1
  let zoomX = 0
  let zoomY = 0
  let animTimer = 0

  // Theo dõi chạm 1 ngón
  let touchStartX = 0
  let touchStartY = 0
  let touchStartTime = 0
  let touchMoved = false
  let touchOnInteractive = false
  let touchWasLongPress = false

  // Theo dõi chạm 2 ngón (pinch)
  let isPinching = false
  let pinchStartDist = 0
  let pinchStartScale = 1
  let pinchStartMid = { x: 0, y: 0 }
  let pinchStartOffset = { x: 0, y: 0 }

  // Theo dõi kéo pan khi đã zoom
  let isPanning = false
  let panStartX = 0
  let panStartY = 0
  let panOriginX = 0
  let panOriginY = 0

  // Theo dõi double-tap
  let lastTapTime = 0
  let lastTapX = 0
  let lastTapY = 0

  function setStoryVisible(next) {
    if (storyVisible === next) return
    storyVisible = next
    root.classList.toggle('is-story-visible', next)
    if (typeof onStoryChange === 'function') onStoryChange(next)
  }

  function clearLongPress() {
    if (longPressTimer) {
      clearTimeout(longPressTimer)
      longPressTimer = 0
    }
  }

  function clearSingleTap() {
    if (singleTapTimer) {
      clearTimeout(singleTapTimer)
      singleTapTimer = 0
    }
  }

  function setZoomedFlag(next) {
    if (isZoomed === next) return
    isZoomed = next
    root.classList.toggle('is-zoomed', next)
    if (typeof onZoomChange === 'function') onZoomChange(next)
  }

  function getPanBounds(scale) {
    const w = root.clientWidth || window.innerWidth || 360
    const h = root.clientHeight || window.innerHeight || 640
    const maxX = Math.max(0, ((scale - 1) * w) / 2)
    const maxY = Math.max(0, ((scale - 1) * h) / 2)
    return { maxX, maxY }
  }

  function applyZoomTransform(slide, { animate = false } = {}) {
    if (!slide) return
    if (animate) {
      slide.classList.add('is-zoom-animating')
      if (animTimer) clearTimeout(animTimer)
      animTimer = setTimeout(() => {
        slide.classList.remove('is-zoom-animating')
        animTimer = 0
      }, 260)
    } else {
      slide.classList.remove('is-zoom-animating')
    }
    const { maxX, maxY } = getPanBounds(zoomScale)
    zoomX = clamp(zoomX, -maxX, maxX)
    zoomY = clamp(zoomY, -maxY, maxY)
    slide.style.setProperty('--ttv-zoom-s', zoomScale.toFixed(4))
    slide.style.setProperty('--ttv-zoom-x', `${zoomX.toFixed(2)}px`)
    slide.style.setProperty('--ttv-zoom-y', `${zoomY.toFixed(2)}px`)
  }

  function resetZoom(targetSlide = activeZoomSlide, { animate = false } = {}) {
    zoomScale = 1
    zoomX = 0
    zoomY = 0
    isPinching = false
    isPanning = false
    if (targetSlide) {
      applyZoomTransform(targetSlide, { animate })
    }
    activeZoomSlide = null
    setZoomedFlag(false)
  }

  function toggleDoubleTapZoom(clientX, clientY) {
    const slide = getActiveSlide?.()
    if (!slide) return
    clearLongPress()
    setStoryVisible(false)

    if (zoomScale > 1.05) {
      resetZoom(activeZoomSlide || slide, { animate: true })
      return
    }

    activeZoomSlide = slide
    zoomScale = DOUBLE_TAP_ZOOM
    const rect = root.getBoundingClientRect()
    const relX = clientX - (rect.left + rect.width / 2)
    const relY = clientY - (rect.top + rect.height / 2)
    zoomX = -relX * (zoomScale - 1) * 0.55
    zoomY = -relY * (zoomScale - 1) * 0.55
    applyZoomTransform(slide, { animate: true })
    setZoomedFlag(true)
  }

  function onContextMenu(e) {
    if (!isInteractiveTarget(e.target)) {
      e.preventDefault()
    }
  }

  function onTouchStart(e) {
    if (destroyed) return
    const touches = e.touches
    if (touches.length === 2) {
      // Ưu tiên cao nhất: Pinch-to-zoom 2 ngón -> hủy Long Press & ẩn Story ngay
      clearLongPress()
      clearSingleTap()
      setStoryVisible(false)
      touchMoved = true
      isPanning = false

      const slide = activeZoomSlide || getActiveSlide?.()
      if (!slide) return
      activeZoomSlide = slide
      isPinching = true
      pinchStartDist = Math.max(12, touchDistance(touches[0], touches[1]))
      pinchStartScale = zoomScale
      pinchStartMid = touchMidpoint(touches[0], touches[1])
      pinchStartOffset = { x: zoomX, y: zoomY }
      setZoomedFlag(true)
      return
    }

    if (touches.length !== 1) return
    const t = touches[0]
    touchOnInteractive = isInteractiveTarget(e.target)
    if (touchOnInteractive) return

    touchStartX = t.clientX
    touchStartY = t.clientY
    touchStartTime = Date.now()
    touchMoved = false
    touchWasLongPress = false

    // Nếu đang ở trạng thái phóng to, 1 ngón sẽ dùng để kéo xem vùng ảnh (pan)
    if (zoomScale > 1.02) {
      clearLongPress()
      isPanning = true
      panStartX = t.clientX
      panStartY = t.clientY
      panOriginX = zoomX
      panOriginY = zoomY
      return
    }

    isPanning = false
    clearLongPress()
    longPressTimer = setTimeout(() => {
      longPressTimer = 0
      if (!touchMoved && !isPinching && zoomScale <= 1.02) {
        touchWasLongPress = true
        setStoryVisible(true)
      }
    }, LONG_PRESS_MS)
  }

  function onTouchMove(e) {
    if (destroyed) return
    const touches = e.touches

    if (isPinching && touches.length === 2 && activeZoomSlide) {
      if (e.cancelable) e.preventDefault()
      const dist = Math.max(12, touchDistance(touches[0], touches[1]))
      const mid = touchMidpoint(touches[0], touches[1])
      zoomScale = clamp(pinchStartScale * (dist / pinchStartDist), MIN_ZOOM, MAX_ZOOM)
      zoomX = pinchStartOffset.x + (mid.x - pinchStartMid.x)
      zoomY = pinchStartOffset.y + (mid.y - pinchStartMid.y)
      applyZoomTransform(activeZoomSlide, { animate: false })
      return
    }

    if (touches.length !== 1) return
    const t = touches[0]

    if (isPanning && activeZoomSlide && zoomScale > 1.02) {
      if (e.cancelable) e.preventDefault()
      zoomX = panOriginX + (t.clientX - panStartX)
      zoomY = panOriginY + (t.clientY - panStartY)
      applyZoomTransform(activeZoomSlide, { animate: false })
      if (Math.hypot(t.clientX - touchStartX, t.clientY - touchStartY) > MOVE_CANCEL_PX) {
        touchMoved = true
      }
      return
    }

    if (touchOnInteractive) return
    const movedDist = Math.hypot(t.clientX - touchStartX, t.clientY - touchStartY)
    if (movedDist > MOVE_CANCEL_PX) {
      touchMoved = true
      clearLongPress()
      if (storyVisible) setStoryVisible(false)
    }
  }

  function onTouchEnd(e) {
    if (destroyed) return

    if (isPinching) {
      if (e.touches.length < 2) {
        isPinching = false
        if (zoomScale < ZOOM_SNAP_RESET) {
          resetZoom(activeZoomSlide, { animate: true })
        } else {
          setZoomedFlag(true)
          if (e.touches.length === 1) {
            isPanning = true
            panStartX = e.touches[0].clientX
            panStartY = e.touches[0].clientY
            panOriginX = zoomX
            panOriginY = zoomY
          }
        }
      }
      return
    }

    if (e.touches.length > 0) return

    clearLongPress()
    const wasLong = touchWasLongPress
    touchWasLongPress = false
    if (storyVisible) setStoryVisible(false)

    if (isPanning) {
      isPanning = false
    }

    if (touchOnInteractive) {
      touchOnInteractive = false
      return
    }

    const elapsed = Date.now() - touchStartTime
    if (wasLong || touchMoved || elapsed >= LONG_PRESS_MS) return

    const changed = e.changedTouches?.[0]
    const tapX = changed ? changed.clientX : touchStartX
    const tapY = changed ? changed.clientY : touchStartY
    const now = Date.now()

    if (
      now - lastTapTime <= DOUBLE_TAP_MS &&
      Math.hypot(tapX - lastTapX, tapY - lastTapY) <= DOUBLE_TAP_DIST_PX
    ) {
      clearSingleTap()
      lastTapTime = 0
      toggleDoubleTapZoom(tapX, tapY)
      return
    }

    lastTapTime = now
    lastTapX = tapX
    lastTapY = tapY
    clearSingleTap()
    singleTapTimer = setTimeout(() => {
      singleTapTimer = 0
      if (!destroyed && !storyVisible && typeof onControlsToggle === 'function') {
        onControlsToggle()
      }
    }, DOUBLE_TAP_MS)
  }

  function onTouchCancel() {
    clearLongPress()
    clearSingleTap()
    touchWasLongPress = false
    touchOnInteractive = false
    isPanning = false
    if (storyVisible) setStoryVisible(false)
    if (isPinching) {
      isPinching = false
      if (zoomScale < ZOOM_SNAP_RESET) {
        resetZoom(activeZoomSlide, { animate: true })
      }
    }
  }

  // Hỗ trợ nhấn giữ bằng chuột trên desktop để kiểm thử dễ dàng
  let mouseDown = false
  let mouseStartX = 0
  let mouseStartY = 0
  let mouseStartTime = 0
  let mouseLong = false

  function onMouseDown(e) {
    if (destroyed || e.button !== 0 || isInteractiveTarget(e.target)) return
    mouseDown = true
    mouseStartX = e.clientX
    mouseStartY = e.clientY
    mouseStartTime = Date.now()
    mouseLong = false
    clearLongPress()
    longPressTimer = setTimeout(() => {
      longPressTimer = 0
      if (mouseDown) {
        mouseLong = true
        setStoryVisible(true)
      }
    }, LONG_PRESS_MS)
  }

  function onMouseMove(e) {
    if (!mouseDown) return
    if (Math.hypot(e.clientX - mouseStartX, e.clientY - mouseStartY) > MOVE_CANCEL_PX) {
      clearLongPress()
      if (storyVisible) setStoryVisible(false)
    }
  }

  function onMouseUp(e) {
    if (!mouseDown) return
    mouseDown = false
    clearLongPress()
    const wasLong = mouseLong
    mouseLong = false
    if (storyVisible) setStoryVisible(false)
    if (wasLong) return
    if (
      Date.now() - mouseStartTime < LONG_PRESS_MS &&
      Math.hypot(e.clientX - mouseStartX, e.clientY - mouseStartY) <= MOVE_CANCEL_PX &&
      typeof onControlsToggle === 'function'
    ) {
      onControlsToggle()
    }
  }

  root.addEventListener('contextmenu', onContextMenu)
  root.addEventListener('touchstart', onTouchStart, { passive: true })
  root.addEventListener('touchmove', onTouchMove, { passive: false })
  root.addEventListener('touchend', onTouchEnd, { passive: true })
  root.addEventListener('touchcancel', onTouchCancel, { passive: true })
  root.addEventListener('mousedown', onMouseDown)
  window.addEventListener('mousemove', onMouseMove)
  window.addEventListener('mouseup', onMouseUp)

  return {
    get isZoomed() {
      return isZoomed
    },
    get isStoryVisible() {
      return storyVisible
    },
    hideStory() {
      clearLongPress()
      setStoryVisible(false)
    },
    resetZoom,
    destroy() {
      destroyed = true
      clearLongPress()
      clearSingleTap()
      if (animTimer) {
        clearTimeout(animTimer)
        animTimer = 0
      }
      resetZoom(activeZoomSlide, { animate: false })
      setStoryVisible(false)
      root.removeEventListener('contextmenu', onContextMenu)
      root.removeEventListener('touchstart', onTouchStart)
      root.removeEventListener('touchmove', onTouchMove)
      root.removeEventListener('touchend', onTouchEnd)
      root.removeEventListener('touchcancel', onTouchCancel)
      root.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    },
  }
}
