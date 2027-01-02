// ES Module feature: tour (Hướng dẫn sử dụng tương tác từng bước — compact, không che giao diện).
// Chỉ dùng localStorage phía trình duyệt; tự động ẩn tuyệt đối trên link khách xem (?id=...).
import { escapeHtml } from '../../core/dom.js'

const STORAGE_KEYS = {
  home: 'lkn_tour_home_seen',
  post: 'lkn_tour_post_seen',
}

const TOUR_INVITE_COPY = {
  home: {
    title: 'Xem hướng dẫn nhanh?',
    desc: '4 bước khám phá trang chủ & tạo album.',
  },
  post: {
    title: 'Hướng dẫn tạo album?',
    desc: '4 bước từ thêm ảnh tới lấy mã QR.',
  },
}

const TOURS = {
  home: [
    {
      title: 'Bộ sưu tập kỷ niệm',
      body: 'Lướt Stories hồi ức, lọc theo ngăn và chuyển Tạp chí ⇄ Xem vuốt.',
      selectors: ['#collection', '.welcome-stage', '.gallery', 'main'],
    },
    {
      title: 'Chế độ Xem vuốt',
      body: 'Xem ảnh toàn màn hình dọc kèm nhạc nền và hiệu ứng hạt bay.',
      selectors: ['[data-primary-nav] [data-nav-key="tiktok"]', '[data-mobile-nav] [data-nav-key="tiktok"]', '[data-open-tiktok-feed]'],
    },
    {
      title: 'Nút + Tạo mới',
      body: 'Tạo trang kỷ niệm mới có ảnh, nhạc, lời nhắn và hẹn giờ.',
      selectors: ['[data-primary-nav] [data-nav-key="post"]', '[data-mobile-nav] [data-nav-key="post"]', 'a[href="#post"]'],
    },
    {
      title: 'Menu Cá nhân',
      body: 'Tài khoản, mục lục, liên kết, sao lưu JSON và tùy chỉnh giao diện.',
      selectors: ['[data-toggle-top-menu]', '[data-open-profile-menu]'],
    },
  ],
  post: [
    {
      title: 'Thêm ảnh & lời nhắn',
      body: 'Chọn ảnh từ máy (tự nén & xóa GPS), nhập tiêu đề và câu chuyện.',
      selectors: ['[data-dropzone]', '[data-studio-form]', 'main'],
      mobileStudioView: 'edit',
    },
    {
      title: 'Giao diện & Cảm xúc',
      body: '4 tab gọn: Mẫu nhanh, Màu & Chữ, Nhạc & Hiệu ứng và Hẹn giờ.',
      selectors: ['.studio-customize-box', '.studio-editor-col'],
      mobileStudioView: 'edit',
    },
    {
      title: 'Xem trước trực tiếp',
      body: 'Xem tức thì màu bìa, kiểu chữ, độ phủ tối và độ mờ ảnh nền.',
      selectors: ['.live-preview', '[data-studio-preview]', '[data-studio-view="preview"]'],
      mobileStudioView: 'preview',
    },
    {
      title: 'Lưu & lấy mã QR',
      body: 'Bấm lưu, sau đó bật chia sẻ công khai hoặc tải QR trong album.',
      selectors: ['.studio-submit-bar', '[data-studio-floating-submit]'],
      mobileStudioView: 'edit',
    },
  ],
}

function readSeen(tourId) {
  const key = STORAGE_KEYS[tourId]
  if (!key) return true
  try {
    return globalThis.localStorage?.getItem(key) === '1'
  } catch {
    return false
  }
}

function markSeen(tourId) {
  const key = STORAGE_KEYS[tourId]
  if (!key) return
  try {
    globalThis.localStorage?.setItem(key, '1')
  } catch {
    // Bỏ qua lỗi hạn mức localStorage
  }
}

function isElementVisible(el) {
  if (!el || !el.isConnected) return false
  const style = window.getComputedStyle(el)
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
    return false
  }
  const rect = el.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}

function resolveTargetEl(selectors = []) {
  for (const sel of selectors) {
    let matches = []
    try {
      matches = [...document.querySelectorAll(sel)]
    } catch {
      continue
    }
    const visible = matches.find(isElementVisible)
    if (visible) return visible
  }
  return null
}

function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function init(context) {
  let inviteEl = null
  let overlayEl = null
  let ringEl = null
  let cardEl = null
  let activeTourId = null
  let activeStepIdx = 0
  let currentTargetEl = null
  let rafId = 0
  let scrollTimerId = 0
  let splashObserver = null
  let pendingSplashTour = null

  function isGuestBlocked() {
    if (typeof document === 'undefined') return true
    if (document.documentElement.classList.contains('is-public-guest-view')) return true
    if (document.body.dataset.guestView === '1') return true
    if (context.state?.guestView?.enabled) return true
    const appState = context.getService('appState')
    if (appState?.guestView) return true
    return false
  }

  function isSplashActive() {
    return typeof document !== 'undefined' && document.documentElement.classList.contains('has-active-splash')
  }

  function stopSplashWait() {
    if (splashObserver) {
      splashObserver.disconnect()
      splashObserver = null
    }
    pendingSplashTour = null
  }

  function removeInvite() {
    if (inviteEl) {
      inviteEl.remove()
      inviteEl = null
    }
  }

  function switchStudioMobileView(view) {
    if (window.innerWidth > 900) return
    const btn = document.querySelector(`[data-studio-view="${view}"]`)
    if (btn && btn.getAttribute('aria-pressed') !== 'true') {
      btn.click()
    }
  }

  function teardownTour() {
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
    if (scrollTimerId) {
      clearTimeout(scrollTimerId)
      scrollTimerId = 0
    }
    window.removeEventListener('scroll', schedulePosition, true)
    window.removeEventListener('resize', schedulePosition)
    document.removeEventListener('keydown', handleKeydown)
    overlayEl?.remove()
    overlayEl = null
    ringEl = null
    cardEl = null
    currentTargetEl = null
    activeTourId = null
    activeStepIdx = 0
    document.documentElement.classList.remove('has-active-tour')
  }

  function dismissAll() {
    stopSplashWait()
    removeInvite()
    teardownTour()
  }

  function positionSpotlightAndCard() {
    if (!overlayEl || !ringEl || !cardEl) return
    const vw = window.innerWidth
    const vh = window.innerHeight
    const isMobile = vw <= 820
    const pad = isMobile ? 5 : 8
    const target = currentTargetEl && currentTargetEl.isConnected ? currentTargetEl : null

    if (isMobile) {
      // Trên điện thoại: luôn neo thanh hướng dẫn gọn ở mép trên hoặc mép dưới (không bao giờ đè giữa phần tử).
      const cardBottomReserve = 72
      const cardTopSafe = 10
      const targetRect = target && isElementVisible(target) ? target.getBoundingClientRect() : null
      const targetInBottomHalf = targetRect ? (targetRect.top + targetRect.height / 2) > vh * 0.56 : false

      cardEl.classList.toggle('is-dock-top', targetInBottomHalf)
      cardEl.classList.toggle('is-dock-bottom', !targetInBottomHalf)
      cardEl.classList.remove('is-corner-dock', 'is-floating')
      cardEl.style.left = ''
      cardEl.style.top = ''
      cardEl.style.right = ''
      cardEl.style.bottom = targetInBottomHalf ? '' : ''
      cardEl.style.width = ''

      const cardH = Math.min(160, cardEl.getBoundingClientRect().height || 130)
      const safeMinY = targetInBottomHalf ? cardTopSafe + cardH + 8 : 6
      const safeMaxY = targetInBottomHalf ? vh - cardBottomReserve : vh - cardBottomReserve - cardH - 8

      if (targetRect) {
        const rawTop = Math.max(4, targetRect.top - pad)
        const rawBottom = Math.min(vh - 4, targetRect.bottom + pad)
        const clampedTop = Math.max(safeMinY, Math.min(rawTop, safeMaxY - 24))
        const clampedBottom = Math.max(clampedTop + 24, Math.min(rawBottom, safeMaxY))
        const left = Math.max(4, targetRect.left - pad)
        const width = Math.max(24, Math.min(vw - left - 4, targetRect.width + pad * 2))

        ringEl.hidden = false
        ringEl.style.left = `${Math.round(left)}px`
        ringEl.style.top = `${Math.round(clampedTop)}px`
        ringEl.style.width = `${Math.round(width)}px`
        ringEl.style.height = `${Math.round(Math.max(24, clampedBottom - clampedTop))}px`
      } else {
        ringEl.hidden = true
      }
      overlayEl.classList.toggle('is-centered', !targetRect)
      return
    }

    // Trên Desktop: đặt thẻ hướng dẫn ngay phía dưới/trên phần tử; nếu phần tử quá cao thì neo gọn góc dưới phải.
    cardEl.classList.remove('is-dock-top', 'is-dock-bottom')
    if (target && isElementVisible(target)) {
      const r = target.getBoundingClientRect()
      const left = Math.max(4, r.left - pad)
      const top = Math.max(4, r.top - pad)
      const width = Math.min(vw - left - 4, r.width + pad * 2)
      const height = Math.min(vh - top - 4, r.height + pad * 2)

      ringEl.hidden = false
      ringEl.style.left = `${Math.round(left)}px`
      ringEl.style.top = `${Math.round(top)}px`
      ringEl.style.width = `${Math.round(Math.max(24, width))}px`
      ringEl.style.height = `${Math.round(Math.max(24, height))}px`
      overlayEl.classList.remove('is-centered')

      const cardW = Math.min(340, vw - 32)
      const cardH = Math.max(150, cardEl.getBoundingClientRect().height || 170)
      const spaceBelow = vh - (top + height) - 18
      const spaceAbove = top - 18

      if (spaceBelow >= cardH + 12 || spaceAbove >= cardH + 12) {
        cardEl.classList.add('is-floating')
        cardEl.classList.remove('is-corner-dock')
        const cardTop = spaceBelow >= cardH + 12 ? top + height + 12 : top - cardH - 12
        const idealLeft = left + width / 2 - cardW / 2
        const cardLeft = Math.max(16, Math.min(vw - cardW - 16, idealLeft))
        cardEl.style.width = `${Math.round(cardW)}px`
        cardEl.style.left = `${Math.round(cardLeft)}px`
        cardEl.style.top = `${Math.round(cardTop)}px`
        cardEl.style.right = ''
        cardEl.style.bottom = ''
      } else {
        // Phần tử chiếm gần hết chiều cao -> neo gọn ở góc dưới phải để không che vùng đang xem
        cardEl.classList.remove('is-floating')
        cardEl.classList.add('is-corner-dock')
        cardEl.style.width = `${Math.round(cardW)}px`
        cardEl.style.left = ''
        cardEl.style.top = ''
        cardEl.style.right = '20px'
        cardEl.style.bottom = '20px'
      }
    } else {
      ringEl.hidden = true
      cardEl.classList.remove('is-floating')
      cardEl.classList.add('is-corner-dock')
      cardEl.style.width = `${Math.min(340, vw - 32)}px`
      cardEl.style.left = ''
      cardEl.style.top = ''
      cardEl.style.right = '20px'
      cardEl.style.bottom = '20px'
      overlayEl.classList.remove('is-centered')
    }
  }

  function schedulePosition() {
    if (rafId) return
    rafId = requestAnimationFrame(() => {
      rafId = 0
      positionSpotlightAndCard()
    })
  }

  function handleKeydown(e) {
    if (!activeTourId) return
    if (e.key === 'Escape') {
      e.preventDefault()
      finishTour()
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      goStep(activeStepIdx + 1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      if (activeStepIdx > 0) goStep(activeStepIdx - 1)
    }
  }

  function finishTour() {
    if (activeTourId) markSeen(activeTourId)
    const wasPost = activeTourId === 'post'
    teardownTour()
    if (wasPost) switchStudioMobileView('edit')
  }

  function renderStepCard() {
    const steps = TOURS[activeTourId] || []
    const step = steps[activeStepIdx]
    if (!step || !cardEl) return
    const total = steps.length
    const isFirst = activeStepIdx === 0
    const isLast = activeStepIdx === total - 1
    const pct = Math.round(((activeStepIdx + 1) / total) * 100)

    cardEl.innerHTML = `
      <div class="lkn-tour-head">
        <div class="lkn-tour-head-main">
          <span class="lkn-tour-progress-label">${activeStepIdx + 1}/${total}</span>
          <h3 class="lkn-tour-title">${escapeHtml(step.title)}</h3>
        </div>
        <button type="button" class="lkn-tour-close" data-tour-close aria-label="Đóng hướng dẫn">×</button>
      </div>
      <div class="lkn-tour-bar" aria-hidden="true">
        <span style="width:${pct}%"></span>
      </div>
      <div class="lkn-tour-body-row">
        <p class="lkn-tour-desc">${escapeHtml(step.body)}</p>
        <div class="lkn-tour-actions">
          ${!isFirst ? '<button type="button" class="lkn-tour-btn" data-tour-prev aria-label="Quay lại">←</button>' : ''}
          <button type="button" class="lkn-tour-btn is-primary" data-tour-next>${isLast ? 'Xong' : 'Tiếp'}</button>
        </div>
      </div>
    `
    cardEl.querySelector('[data-tour-close]')?.addEventListener('click', finishTour)
    cardEl.querySelector('[data-tour-prev]')?.addEventListener('click', () => {
      if (activeStepIdx > 0) goStep(activeStepIdx - 1)
    })
    cardEl.querySelector('[data-tour-next]')?.addEventListener('click', () => {
      if (isLast) finishTour()
      else goStep(activeStepIdx + 1)
    })
  }

  function goStep(index) {
    const steps = TOURS[activeTourId] || []
    if (!steps.length) return finishTour()
    const clamped = Math.max(0, Math.min(steps.length - 1, index))
    activeStepIdx = clamped
    const step = steps[clamped]

    if (activeTourId === 'post' && step.mobileStudioView) {
      switchStudioMobileView(step.mobileStudioView)
    }

    renderStepCard()

    const measureAndScroll = () => {
      currentTargetEl = resolveTargetEl(step.selectors)
      if (currentTargetEl) {
        const rect = currentTargetEl.getBoundingClientRect()
        const isTall = rect.height > window.innerHeight * 0.48
        const needsScroll = rect.top < 64 || rect.bottom > window.innerHeight - 150
        if (needsScroll) {
          currentTargetEl.scrollIntoView({
            behavior: prefersReducedMotion() ? 'auto' : 'smooth',
            block: isTall ? 'start' : 'center',
            inline: 'nearest',
          })
          if (scrollTimerId) clearTimeout(scrollTimerId)
          scrollTimerId = setTimeout(() => {
            scrollTimerId = 0
            positionSpotlightAndCard()
          }, prefersReducedMotion() ? 20 : 300)
        }
      }
      positionSpotlightAndCard()
    }

    requestAnimationFrame(measureAndScroll)
  }

  function startTour(tourId = 'home') {
    if (isGuestBlocked()) return false
    const safeId = tourId === 'post' ? 'post' : 'home'
    if (!TOURS[safeId]) return false
    stopSplashWait()
    removeInvite()
    teardownTour()
    markSeen(safeId)

    activeTourId = safeId
    activeStepIdx = 0

    overlayEl = document.createElement('div')
    overlayEl.className = 'lkn-tour-overlay'
    overlayEl.setAttribute('aria-live', 'polite')

    ringEl = document.createElement('div')
    ringEl.className = 'lkn-tour-ring'
    ringEl.setAttribute('aria-hidden', 'true')

    cardEl = document.createElement('div')
    cardEl.className = 'lkn-tour-card'
    cardEl.setAttribute('role', 'dialog')
    cardEl.setAttribute('aria-modal', 'false')
    cardEl.setAttribute('aria-label', safeId === 'post' ? 'Hướng dẫn tạo trang kỷ niệm' : 'Hướng dẫn tổng quan')

    overlayEl.appendChild(ringEl)
    overlayEl.appendChild(cardEl)
    document.body.appendChild(overlayEl)
    document.documentElement.classList.add('has-active-tour')

    window.addEventListener('scroll', schedulePosition, { passive: true, capture: true })
    window.addEventListener('resize', schedulePosition, { passive: true })
    document.addEventListener('keydown', handleKeydown)

    goStep(0)
    cardEl.querySelector('[data-tour-next]')?.focus({ preventScroll: true })
    return true
  }

  function showInvite(tourId) {
    if (isGuestBlocked() || activeTourId) return
    const copy = TOUR_INVITE_COPY[tourId]
    if (!copy) return
    removeInvite()

    inviteEl = document.createElement('aside')
    inviteEl.className = 'lkn-tour-invite'
    inviteEl.setAttribute('role', 'region')
    inviteEl.setAttribute('aria-label', copy.title)
    inviteEl.innerHTML = `
      <div class="lkn-tour-invite-copy">
        <strong>${escapeHtml(copy.title)}</strong>
        <span>${escapeHtml(copy.desc)}</span>
      </div>
      <div class="lkn-tour-invite-actions">
        <button type="button" class="lkn-tour-btn is-primary" data-tour-invite-start>Xem</button>
        <button type="button" class="lkn-tour-close" data-tour-invite-skip aria-label="Bỏ qua hướng dẫn">Bỏ qua</button>
      </div>
    `
    inviteEl.querySelector('[data-tour-invite-start]')?.addEventListener('click', () => {
      startTour(tourId)
    })
    inviteEl.querySelector('[data-tour-invite-skip]')?.addEventListener('click', () => {
      markSeen(tourId)
      removeInvite()
    })
    document.body.appendChild(inviteEl)
  }

  function maybeOffer(tourId = 'home') {
    if (isGuestBlocked() || activeTourId) return false
    const safeId = tourId === 'post' ? 'post' : 'home'
    if (readSeen(safeId)) {
      removeInvite()
      return false
    }
    if (isSplashActive()) {
      pendingSplashTour = safeId
      if (!splashObserver) {
        splashObserver = new MutationObserver(() => {
          if (!isSplashActive()) {
            const next = pendingSplashTour
            stopSplashWait()
            if (next && !isGuestBlocked() && !readSeen(next)) {
              setTimeout(() => showInvite(next), 320)
            }
          }
        })
        splashObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
      }
      return false
    }
    setTimeout(() => {
      if (!isGuestBlocked() && !activeTourId && !readSeen(safeId)) {
        showInvite(safeId)
      }
    }, 350)
    return true
  }

  return {
    maybeOffer,
    startTour,
    dismissAll,
    isActive: () => Boolean(activeTourId),
  }
}
