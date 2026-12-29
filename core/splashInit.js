// Khởi chạy màn hình chờ tức thì ngay từ <head> (tuân thủ CSP script-src 'self', chặn tuyệt đối nháy trang chính).
;(function () {
  var root = document.documentElement
  var isPublicGiftLink = false
  var isAuthResetLink = false
  try {
    var searchParams = new URLSearchParams(window.location.search || '')
    isPublicGiftLink = Boolean((searchParams.get('id') || '').trim())
    isAuthResetLink =
      searchParams.get('mode') === 'resetPassword' && Boolean((searchParams.get('oobCode') || '').trim())
  } catch (e) {
    isPublicGiftLink = false
    isAuthResetLink = false
  }
  if (isPublicGiftLink || isAuthResetLink) {
    if (isPublicGiftLink) root.classList.add('is-public-guest-view')
    var dropSplash = function () {
      var el = document.getElementById('vn-holiday-splash')
      if (el) el.remove()
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', dropSplash, { once: true })
    } else {
      dropSplash()
    }
    return
  }
  root.classList.add('has-active-splash')

  try {
    if ('scrollRestoration' in history) {
      history.scrollRestoration = 'manual'
    }
    var navEntries =
      window.performance &&
      typeof window.performance.getEntriesByType === 'function' &&
      window.performance.getEntriesByType('navigation')
    var isReload =
      navEntries && navEntries[0]
        ? navEntries[0].type === 'reload'
        : Boolean(window.performance && window.performance.navigation && window.performance.navigation.type === 1)
    if (isReload) {
      var curState = history.state && typeof history.state === 'object' ? Object.assign({}, history.state) : {}
      delete curState.y
      delete curState.jump
      delete curState.focus
      history.replaceState(curState, '')
      root.dataset.resetScrollOnReveal = '1'
    }
    window.scrollTo(0, 0)
  } catch (e) {
    // ignore history/scroll edge cases
  }

  try {
    var fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    var parts = fmt.formatToParts(new Date())
    var get = function (t) {
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].type === t) return Number(parts[i].value) || 0
      }
      return 0
    }
    var d = get('day')
    var m = get('month')

    var preloadSrc = ''
    if ((m === 12 && d >= 30) || (m === 1 && d <= 3)) preloadSrc = './pic/tet-duong-lich.jpg'
    else if (m === 3 && d >= 6 && d <= 9) preloadSrc = './pic/quoc-te-phu-nu.jpg'
    else if (m === 3 && d >= 19 && d <= 21) preloadSrc = './pic/quoc-te-hanh-phuc.jpg'
    else if (m === 4 && d >= 28 && d <= 30) preloadSrc = './pic/giai-phong-30-4.jpg'
    else if (m === 5 && d >= 1 && d <= 2) preloadSrc = './pic/quoc-te-lao-dong.jpg'
    else if (m === 5 && d >= 18 && d <= 20) preloadSrc = './pic/sinh-nhat-bac.jpg'
    else if ((m === 5 && d === 31) || (m === 6 && d <= 2)) preloadSrc = './pic/quoc-te-thieu-nhi.jpg'
    else if (m === 6 && d >= 26 && d <= 29) preloadSrc = './pic/gia-dinh-vn.jpg'
    else if (m === 7 && d >= 26 && d <= 28) preloadSrc = './pic/thuong-binh-liet-si.jpg'
    else if ((m === 8 && d >= 30) || (m === 9 && d <= 4)) preloadSrc = './pic/quoc-khanh-2-9.jpg'
    else if (m === 10 && d >= 18 && d <= 21) preloadSrc = './pic/phu-nu-vn-20-10.jpg'
    else if (m === 11 && d >= 18 && d <= 21) preloadSrc = './pic/nha-giao-20-11.jpg'
    else if (m === 11 && d >= 23 && d <= 25) preloadSrc = './pic/ngay-van-hoa-vn.jpg'
    else if (m === 12 && d >= 22 && d <= 26) preloadSrc = './pic/giang-sinh.jpg'
    else if (!((m === 1 || m === 2) || (m === 8 && d >= 18) || (m === 9 && d <= 29))) preloadSrc = './pic/default.jpg'

    if (preloadSrc) {
      root.dataset.splashPreload = preloadSrc
      var link = document.createElement('link')
      link.rel = 'preload'
      link.as = 'image'
      link.href = preloadSrc
      document.head.appendChild(link)

      var applyPreloadBg = function () {
        var el = document.getElementById('vn-holiday-splash')
        if (!el || el.dataset.splashManaged === '1') return
        var bg = el.querySelector('[data-splash-bg]')
        if (!bg || bg.getAttribute('src')) return
        bg.fetchPriority = 'high'
        bg.decoding = 'async'
        var markReady = function () { bg.classList.add('is-ready') }
        bg.addEventListener('load', markReady, { once: true })
        bg.addEventListener('error', markReady, { once: true })
        bg.src = preloadSrc
        if (bg.complete && bg.naturalWidth > 0) markReady()
      }
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', applyPreloadBg, { once: true })
      } else {
        applyPreloadBg()
      }
    }
  } catch (e) {
    // ignore Intl edge cases; splash.js will hydrate full lunar/solar data
  }

  // Chốt an toàn phòng trường hợp trình duyệt chặn JS module hoặc mất kết nối đột ngột
  window.__lknSplashFailsafe = window.setTimeout(function () {
    var el = document.getElementById('vn-holiday-splash')
    if (el && el.dataset.splashManaged !== '1') {
      root.classList.remove('has-active-splash', 'is-splash-revealing', 'is-splash-revealing-quick')
      el.remove()
    }
  }, 10000)
})()
