// Tính năng màn hình chờ chào mừng 3 giây tự động nhận diện 18 ngày lễ Việt Nam.
// Chỉ hiển thị 1 lần mỗi phiên truy cập (sessionStorage) để không làm phiền người dùng.

import { escapeHtml } from '../../core/dom.js'
import { resolveHolidaySplash } from '../../core/lunar.js'

const SPLASH_SESSION_KEY = 'lkn_holiday_splash_seen_v1'
const SPLASH_DURATION_MS = 3000
const SPLASH_FADE_MS = 600

function hasSeenSplashThisSession() {
  try {
    return globalThis.sessionStorage?.getItem(SPLASH_SESSION_KEY) === '1'
  } catch {
    return false
  }
}

function markSplashSeenThisSession() {
  try {
    globalThis.sessionStorage?.setItem(SPLASH_SESSION_KEY, '1')
  } catch {
    // Bỏ qua nếu trình duyệt chặn sessionStorage
  }
}

export function showHolidaySplash({ force = false, date } = {}) {
  if (typeof document === 'undefined' || !document.body) return Promise.resolve(false)
  if (!force && hasSeenSplashThisSession()) return Promise.resolve(false)
  if (document.getElementById('vn-holiday-splash')) return Promise.resolve(false)

  const info = resolveHolidaySplash(date || new Date())
  markSplashSeenThisSession()

  const el = document.createElement('div')
  el.id = 'vn-holiday-splash'
  el.className = 'vn-splash'
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-modal', 'true')
  el.setAttribute('aria-label', info.title)
  el.innerHTML = `<img class="vn-splash-bg" src="${escapeHtml(info.image)}" alt="" decoding="async" />
    <div class="vn-splash-scrim" aria-hidden="true"></div>
    <button type="button" class="vn-splash-skip" data-splash-skip>Bỏ qua →</button>
    <div class="vn-splash-card">
      <span class="vn-splash-badge">${escapeHtml(info.badge)}</span>
      <h1 class="vn-splash-title">${escapeHtml(info.title)}</h1>
      <p class="vn-splash-greeting">${escapeHtml(info.greeting)}</p>
      <p class="vn-splash-slogan">${escapeHtml(info.slogan)}</p>
    </div>
    <div class="vn-splash-progress" aria-hidden="true"><div class="vn-splash-progress-fill"></div></div>`

  document.body.appendChild(el)
  requestAnimationFrame(() => {
    el.classList.add('is-active')
  })

  return new Promise((resolve) => {
    let closed = false
    let autoTimer = 0
    const onKeyDown = (e) => {
      if (e.key === 'Escape') close()
    }
    const close = () => {
      if (closed) return
      closed = true
      if (autoTimer) clearTimeout(autoTimer)
      document.removeEventListener('keydown', onKeyDown)
      el.classList.add('is-leaving')
      setTimeout(() => {
        el.remove()
        resolve(true)
      }, SPLASH_FADE_MS)
    }
    el.querySelector('[data-splash-skip]')?.addEventListener('click', close)
    document.addEventListener('keydown', onKeyDown)
    autoTimer = setTimeout(close, SPLASH_DURATION_MS)
  })
}

export function init() {
  return {
    showHolidaySplash,
    resolveHolidaySplash,
  }
}
