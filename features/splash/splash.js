// Tính năng màn hình chờ chào mừng 5 giây tự động nhận diện 18 ngày lễ Việt Nam.
// Luôn hiển thị mỗi khi mở trang mới hoặc tải lại (F5 / Reload); không lặp lại khi chuyển #hash.

import { resolveHolidaySplash } from '../../core/lunar.js'

const SPLASH_DURATION_MS = 5000
const SPLASH_FADE_MS = 700

let activeCloseFn = null
let activeStarted = false

function clearHeadFailsafe() {
  if (typeof window !== 'undefined' && window.__lknSplashFailsafe) {
    clearTimeout(window.__lknSplashFailsafe)
    window.__lknSplashFailsafe = 0
  }
}

function unlockScroll() {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.remove('has-active-splash')
  }
}

function createSplashFallbackElement() {
  const el = document.createElement('div')
  el.id = 'vn-holiday-splash'
  el.className = 'vn-splash'
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-modal', 'true')
  el.setAttribute('aria-label', 'Lưu Kỷ Niệm')
  el.innerHTML = `<img class="vn-splash-bg" data-splash-bg alt="" decoding="async" />
    <div class="vn-splash-scrim" aria-hidden="true"></div>
    <div class="vn-splash-stars" aria-hidden="true">
      <span class="vn-star s1"></span><span class="vn-star s2"></span>
      <span class="vn-star s3"></span><span class="vn-star s4"></span>
      <span class="vn-star s5"></span><span class="vn-star s6"></span>
      <span class="vn-star s7"></span><span class="vn-star s8"></span>
    </div>
    <button type="button" class="vn-splash-skip" data-splash-skip>Bỏ qua →</button>
    <div class="vn-splash-card">
      <div class="vn-splash-lunar" aria-hidden="true">
        <span class="vn-lunar-halo"></span>
        <span class="vn-lunar-orbit"><i class="vn-lunar-bead"></i></span>
        <svg class="vn-lunar-svg" viewBox="0 0 100 100" focusable="false">
          <circle cx="50" cy="50" r="34" fill="#f7e8a6" opacity="0.2" />
          <path d="M 60 18 A 34 34 0 1 0 60 82 A 28 34 0 0 1 60 18 Z" fill="#f7e8a6" />
        </svg>
      </div>
      <span class="vn-splash-badge" data-splash-badge></span>
      <h1 class="vn-splash-title" data-splash-title></h1>
      <p class="vn-splash-greeting" data-splash-greeting></p>
      <p class="vn-splash-slogan" data-splash-slogan></p>
    </div>
    <div class="vn-splash-progress" aria-hidden="true">
      <div class="vn-splash-progress-fill" data-splash-progress-fill>
        <span class="vn-splash-progress-spark"></span>
      </div>
    </div>`
  document.body.prepend(el)
  return el
}

export function dismissHolidaySplash({ immediate = true } = {}) {
  clearHeadFailsafe()
  if (typeof activeCloseFn === 'function') {
    activeCloseFn({ immediate })
    return
  }
  const el = typeof document !== 'undefined' ? document.getElementById('vn-holiday-splash') : null
  if (!el) {
    unlockScroll()
    return
  }
  if (immediate) {
    unlockScroll()
    el.remove()
    return
  }
  el.classList.add('is-leaving')
  setTimeout(() => {
    unlockScroll()
    el.remove()
  }, SPLASH_FADE_MS)
}

function launchMoonToHeaderFlight(splashEl, { durationMs = 920 } = {}) {
  const prefersReduced =
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (prefersReduced) return Promise.resolve()

  const sourceEl = splashEl?.querySelector('.vn-splash-lunar')
  if (!sourceEl) return Promise.resolve()

  const fromRect = sourceEl.getBoundingClientRect()
  if (!fromRect.width || !fromRect.height) return Promise.resolve()

  const targetEl = document.querySelector('[data-brand-moon]')
  const targetRectRaw = targetEl?.getBoundingClientRect()
  const hasTarget = targetRectRaw && targetRectRaw.width > 4 && targetRectRaw.height > 4
  const toRect = hasTarget
    ? targetRectRaw
    : { left: 20, top: 14, width: 36, height: 36 }

  // Khớp chính xác kích thước vòng mặt trăng bên trong SVG 58px -> logo header (~36px)
  const sourceSvg = sourceEl.querySelector('.vn-lunar-svg')
  const svgRect = sourceSvg ? sourceSvg.getBoundingClientRect() : fromRect
  const startW = svgRect.width || 58
  const startH = svgRect.height || 58
  const startCx = svgRect.left + startW / 2
  const startCy = svgRect.top + startH / 2
  const targetCx = toRect.left + toRect.width / 2
  const targetCy = toRect.top + toRect.height / 2
  const dx = targetCx - startCx
  const dy = targetCy - startCy
  const endScale = Math.max(0.42, Math.min(1.1, (toRect.width || 36) / startW))

  const flyer = document.createElement('div')
  flyer.className = 'vn-lunar-flyer'
  flyer.setAttribute('aria-hidden', 'true')
  flyer.style.left = `${svgRect.left.toFixed(1)}px`
  flyer.style.top = `${svgRect.top.toFixed(1)}px`
  flyer.style.width = `${startW.toFixed(1)}px`
  flyer.style.height = `${startH.toFixed(1)}px`
  flyer.style.transform = 'translate3d(0, 0, 0) scale(1) rotate(0deg)'
  flyer.innerHTML = sourceEl.innerHTML

  document.body.appendChild(flyer)
  splashEl.classList.add('is-flight-started')

  return new Promise((resolve) => {
    // Khởi tạo đường bay hơi nghiêng mềm mại (vòng cung nhẹ sang trái lên trên)
    if (typeof flyer.animate === 'function') {
      const anim = flyer.animate(
        [
          {
            transform: 'translate3d(0, 0, 0) scale(1) rotate(0deg)',
            opacity: 1,
          },
          {
            transform: `translate3d(${(dx * 0.58 - 22).toFixed(1)}px, ${(dy * 0.42 - 18).toFixed(1)}px, 0) scale(${(1 + (endScale - 1) * 0.46).toFixed(3)}) rotate(-12deg)`,
            opacity: 1,
            offset: 0.48,
          },
          {
            transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${endScale.toFixed(3)}) rotate(-14deg)`,
            opacity: 0.96,
          },
        ],
        {
          duration: durationMs,
          easing: 'cubic-bezier(0.32, 0.08, 0.24, 1)',
          fill: 'forwards',
        },
      )
      requestAnimationFrame(() => {
        flyer.classList.add('is-flying')
      })
      anim.onfinish = () => {
        if (targetEl) {
          targetEl.classList.remove('is-moon-landed')
          void targetEl.offsetWidth
          targetEl.classList.add('is-moon-landed')
          setTimeout(() => targetEl.classList.remove('is-moon-landed'), 720)
        }
        flyer.style.transition = 'opacity 0.2s ease'
        flyer.style.opacity = '0'
        setTimeout(() => {
          flyer.remove()
          resolve()
        }, 210)
      }
      return
    }

    // Fallback cho trình duyệt rất cũ
    flyer.style.transition = `transform ${durationMs}ms cubic-bezier(0.32, 0.08, 0.24, 1), opacity 0.2s ease ${durationMs}ms`
    requestAnimationFrame(() => {
      flyer.classList.add('is-flying')
      flyer.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${endScale.toFixed(3)}) rotate(-14deg)`
    })
    setTimeout(() => {
      flyer.remove()
      resolve()
    }, durationMs + 220)
  })
}

export function showHolidaySplash({ date } = {}) {
  if (typeof document === 'undefined' || !document.body) return Promise.resolve(false)
  if (activeStarted) return Promise.resolve(false)
  activeStarted = true
  clearHeadFailsafe()

  const info = resolveHolidaySplash(date || new Date())
  const el = document.getElementById('vn-holiday-splash') || createSplashFallbackElement()
  el.dataset.splashManaged = '1'
  el.setAttribute('aria-label', info.title)
  document.documentElement.classList.add('has-active-splash')

  const badgeEl = el.querySelector('[data-splash-badge]')
  const titleEl = el.querySelector('[data-splash-title]')
  const greetingEl = el.querySelector('[data-splash-greeting]')
  const sloganEl = el.querySelector('[data-splash-slogan]')
  const bgEl = el.querySelector('[data-splash-bg]')

  if (badgeEl) badgeEl.textContent = info.badge
  if (titleEl) titleEl.textContent = info.title
  if (greetingEl) greetingEl.textContent = info.greeting
  if (sloganEl) sloganEl.textContent = info.slogan

  if (bgEl) {
    const markReady = () => bgEl.classList.add('is-ready')
    bgEl.fetchPriority = 'high'
    bgEl.decoding = 'sync'
    if (bgEl.getAttribute('src') !== info.image) {
      bgEl.addEventListener('load', markReady, { once: true })
      bgEl.addEventListener('error', markReady, { once: true })
      bgEl.src = info.image
    }
    if (bgEl.complete && bgEl.naturalWidth > 0) {
      markReady()
    }
  }

  requestAnimationFrame(() => {
    el.classList.add('is-active')
  })

  return new Promise((resolve) => {
    let closed = false
    let flightStarted = false
    let autoTimer = 0
    const onKeyDown = (e) => {
      if (e.key === 'Escape') close({ immediate: false, quick: true })
    }
    const close = ({ immediate = false, quick = false } = {}) => {
      if (closed) return
      closed = true
      activeCloseFn = null
      if (autoTimer) clearTimeout(autoTimer)
      document.removeEventListener('keydown', onKeyDown)
      if (immediate) {
        document.querySelectorAll('.vn-lunar-flyer').forEach((n) => n.remove())
        unlockScroll()
        el.remove()
        resolve(true)
        return
      }
      if (!flightStarted) {
        flightStarted = true
        launchMoonToHeaderFlight(el, { durationMs: quick ? 620 : 920 })
      }
      el.classList.add('is-leaving')
      setTimeout(() => {
        unlockScroll()
        el.remove()
        resolve(true)
      }, SPLASH_FADE_MS)
    }
    activeCloseFn = close
    el.querySelector('[data-splash-skip]')?.addEventListener('click', () => close({ immediate: false, quick: true }))
    document.addEventListener('keydown', onKeyDown)
    // Khi gần hết 5s (ở 4.65s), mặt trăng bắt đầu cất cánh bay vòng cung lên góc trái trên khớp đúng logo Header
    autoTimer = setTimeout(() => close({ immediate: false, quick: false }), Math.max(1000, SPLASH_DURATION_MS - 350))
  })
}

export function init() {
  return {
    showHolidaySplash,
    dismissHolidaySplash,
    resolveHolidaySplash,
  }
}
