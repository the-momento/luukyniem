// Tính năng màn hình chờ chào mừng 5 giây tự động nhận diện 18 ngày lễ Việt Nam.
// Luôn hiển thị mỗi khi mở trang mới hoặc tải lại (F5 / Reload); không lặp lại khi chuyển #hash.

import { resolveHolidaySplash } from '../../core/lunar.js'

const SPLASH_DURATION_MS = 6000
const SPLASH_FADE_MS = 1950
const SPLASH_QUICK_FADE_MS = 850
const MOON_FLIGHT_MS = 2500
const MOON_FLIGHT_QUICK_MS = 1100

let activeCloseFn = null
let activeStarted = false

function clearHeadFailsafe() {
  if (typeof window !== 'undefined' && window.__lknSplashFailsafe) {
    clearTimeout(window.__lknSplashFailsafe)
    window.__lknSplashFailsafe = 0
  }
}

function clearBrandRevealClasses() {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.classList.remove(
    'has-active-splash',
    'is-splash-revealing',
    'is-splash-revealing-quick',
    'is-brand-awaiting-moon',
    'is-brand-awaiting-label',
  )
  document.querySelector('[data-brand-label]')?.classList.remove('is-brand-label-in')
}

function unlockScroll() {
  if (typeof document !== 'undefined') {
    const root = document.documentElement
    root.classList.remove(
      'has-active-splash',
      'is-splash-revealing',
      'is-splash-revealing-quick',
    )
    if (root.dataset.resetScrollOnReveal === '1') {
      delete root.dataset.resetScrollOnReveal
      try {
        window.scrollTo({ top: 0, behavior: 'instant' })
      } catch {
        window.scrollTo(0, 0)
      }
    }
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
          <defs>
            <mask id="splash-moon-phase-mask" maskUnits="userSpaceOnUse" x="-20" y="-20" width="140" height="140">
              <rect x="-20" y="-20" width="140" height="140" fill="#000000" />
              <circle cx="50" cy="50" r="39" fill="#ffffff" />
              <circle cx="68" cy="50" r="37" fill="#000000" />
            </mask>
          </defs>
          <g transform="rotate(-32 50 50)">
            <circle cx="50" cy="50" r="38" fill="#f7e8a6" mask="url(#splash-moon-phase-mask)" />
          </g>
        </svg>
      </div>
      <h1 class="vn-splash-title" data-splash-title></h1>
      <p class="vn-splash-greeting" data-splash-greeting></p>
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
    clearBrandRevealClasses()
    el.remove()
    return
  }
  el.classList.add('is-leaving')
  document.documentElement.classList.add('is-splash-revealing')
  setTimeout(() => {
    unlockScroll()
    el.remove()
  }, SPLASH_FADE_MS)
}

function launchMoonToHeaderFlight(splashEl, { durationMs = MOON_FLIGHT_MS } = {}) {
  const prefersReduced =
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (prefersReduced) {
    clearBrandRevealClasses()
    return Promise.resolve()
  }

  const root = document.documentElement
  const sourceEl = splashEl?.querySelector('.vn-splash-lunar')
  if (!sourceEl) {
    clearBrandRevealClasses()
    return Promise.resolve()
  }

  const fromRect = sourceEl.getBoundingClientRect()
  if (!fromRect.width || !fromRect.height) {
    clearBrandRevealClasses()
    return Promise.resolve()
  }

  const targetEl = document.querySelector('[data-brand-moon]')
  const labelEl = document.querySelector('[data-brand-label]')
  const targetRectRaw = targetEl?.getBoundingClientRect()
  const hasTarget = targetRectRaw && targetRectRaw.width > 4 && targetRectRaw.height > 4
  const toRect = hasTarget
    ? targetRectRaw
    : { left: 20, top: 14, width: 36, height: 36 }

  // Giữ logo thật và chữ "LƯU KỶ NIỆM" ẩn hoàn toàn khi mặt trăng đang bay lên
  root.classList.add('is-brand-awaiting-moon')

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
    .replace(/splash-moon-phase-mask/g, 'splash-flyer-moon-mask')

  document.body.appendChild(flyer)
  splashEl.classList.add('is-flight-started')

  let merged = false
  const completeMergeAndRevealLabel = () => {
    if (merged) return
    merged = true
    // Bước 1: Mặt trăng thật hòa vào và tỏa sáng nhẹ trước
    root.classList.remove('is-brand-awaiting-moon')
    root.classList.add('is-brand-awaiting-label')
    if (targetEl) {
      targetEl.classList.remove('is-moon-landed')
      void targetEl.offsetWidth
      targetEl.classList.add('is-moon-landed')
      setTimeout(() => targetEl.classList.remove('is-moon-landed'), 900)
    }
    flyer.style.transition = 'opacity 0.3s ease'
    flyer.style.opacity = '0'
    setTimeout(() => flyer.remove(), 320)

    // Bước 2: Sau khi mặt trăng đã hòa khít vào logo (~280ms), chữ "LƯU KỶ NIỆM" hiện mờ từ từ sáng lên tại nguyên vị trí
    setTimeout(() => {
      root.classList.remove('is-brand-awaiting-label')
      if (labelEl) {
        labelEl.classList.add('is-brand-label-in')
        setTimeout(() => labelEl.classList.remove('is-brand-label-in'), 1120)
      }
    }, 280)
  }

  return new Promise((resolve) => {
    let settled = false
    let safetyTimer = 0
    const finishFlight = () => {
      if (settled) return
      settled = true
      if (safetyTimer) clearTimeout(safetyTimer)
      completeMergeAndRevealLabel()
      resolve()
    }
    // Chốt an toàn cho Zalo/Messenger WebView hoặc tab chạy nền (onfinish có thể không kích hoạt)
    safetyTimer = setTimeout(finishFlight, durationMs + 400)

    // Đường bay chậm 2.5s hơi nghiêng ở giữa rồi đáp thẳng khớp 1:1 với góc logo trên Header
    if (typeof flyer.animate === 'function') {
      const anim = flyer.animate(
        [
          {
            transform: 'translate3d(0, 0, 0) scale(1) rotate(0deg)',
            opacity: 1,
          },
          {
            transform: `translate3d(${(dx * 0.54 - 28).toFixed(1)}px, ${(dy * 0.42 - 22).toFixed(1)}px, 0) scale(${(1 + (endScale - 1) * 0.45).toFixed(3)}) rotate(-10deg)`,
            opacity: 1,
            offset: 0.48,
          },
          {
            transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${endScale.toFixed(3)}) rotate(0deg)`,
            opacity: 1,
          },
        ],
        {
          duration: durationMs,
          easing: 'cubic-bezier(0.28, 0.08, 0.22, 1)',
          fill: 'forwards',
        },
      )
      requestAnimationFrame(() => {
        flyer.classList.add('is-flying')
      })
      anim.onfinish = finishFlight
      anim.oncancel = finishFlight
      return
    }

    // Fallback cho trình duyệt rất cũ
    flyer.style.transition = `transform ${durationMs}ms cubic-bezier(0.28, 0.08, 0.22, 1)`
    requestAnimationFrame(() => {
      flyer.classList.add('is-flying')
      flyer.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${endScale.toFixed(3)}) rotate(0deg)`
    })
    setTimeout(() => {
      completeMergeAndRevealLabel()
      resolve()
    }, durationMs)
  })
}

export function showHolidaySplash({ date } = {}) {
  if (typeof document === 'undefined' || !document.body) return Promise.resolve(false)
  if (activeStarted) return Promise.resolve(false)
  try {
    const sp = new URLSearchParams(globalThis.location?.search || '')
    if (String(sp.get('id') || '').trim()) {
      clearHeadFailsafe()
      clearBrandRevealClasses()
      document.getElementById('vn-holiday-splash')?.remove()
      return Promise.resolve(false)
    }
  } catch {
    // ignore URL edge cases
  }
  activeStarted = true
  clearHeadFailsafe()

  const info = resolveHolidaySplash(date || new Date())
  const el = document.getElementById('vn-holiday-splash') || createSplashFallbackElement()
  el.dataset.splashManaged = '1'
  el.setAttribute('aria-label', info.title)
  document.documentElement.classList.add('has-active-splash', 'is-brand-awaiting-moon')

  const titleEl = el.querySelector('[data-splash-title]')
  const greetingEl = el.querySelector('[data-splash-greeting]')
  const bgEl = el.querySelector('[data-splash-bg]')

  if (titleEl) titleEl.textContent = info.title
  if (greetingEl) greetingEl.textContent = info.greeting

  if (bgEl) {
    const markReady = () => bgEl.classList.add('is-ready')
    bgEl.fetchPriority = 'high'
    bgEl.decoding = 'async'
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
        clearBrandRevealClasses()
        el.remove()
        resolve(true)
        return
      }
      if (!flightStarted) {
        flightStarted = true
        launchMoonToHeaderFlight(el, { durationMs: quick ? MOON_FLIGHT_QUICK_MS : MOON_FLIGHT_MS })
      }
      const fadeMs = quick ? SPLASH_QUICK_FADE_MS : SPLASH_FADE_MS
      const root = document.documentElement
      requestAnimationFrame(() => {
        el.classList.add('is-leaving')
        if (quick) el.classList.add('is-leaving-quick')
        requestAnimationFrame(() => {
          root.classList.add('is-splash-revealing')
          if (quick) root.classList.add('is-splash-revealing-quick')
        })
      })
      setTimeout(() => {
        unlockScroll()
        el.remove()
        resolve(true)
      }, fadeMs)
    }
    activeCloseFn = close
    el.querySelector('[data-splash-skip]')?.addEventListener('click', () => close({ immediate: false, quick: true }))
    document.addEventListener('keydown', onKeyDown)
    // Khi gần hết 6s (ở 5.05s), mặt trăng bắt đầu cất cánh bay chậm vòng cung lên góc trái trên
    autoTimer = setTimeout(() => close({ immediate: false, quick: false }), Math.max(1200, SPLASH_DURATION_MS - 950))
  })
}

export function init() {
  return {
    showHolidaySplash,
    dismissHolidaySplash,
    resolveHolidaySplash,
  }
}
