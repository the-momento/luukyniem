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
    let autoTimer = 0
    const onKeyDown = (e) => {
      if (e.key === 'Escape') close({ immediate: false })
    }
    const close = ({ immediate = false } = {}) => {
      if (closed) return
      closed = true
      activeCloseFn = null
      if (autoTimer) clearTimeout(autoTimer)
      document.removeEventListener('keydown', onKeyDown)
      if (immediate) {
        unlockScroll()
        el.remove()
        resolve(true)
        return
      }
      el.classList.add('is-leaving')
      setTimeout(() => {
        unlockScroll()
        el.remove()
        resolve(true)
      }, SPLASH_FADE_MS)
    }
    activeCloseFn = close
    el.querySelector('[data-splash-skip]')?.addEventListener('click', () => close({ immediate: false }))
    document.addEventListener('keydown', onKeyDown)
    autoTimer = setTimeout(() => close({ immediate: false }), SPLASH_DURATION_MS)
  })
}

export function init() {
  return {
    showHolidaySplash,
    dismissHolidaySplash,
    resolveHolidaySplash,
  }
}
