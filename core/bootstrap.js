// Điểm khởi động ES Module duy nhất của Lưu Kỷ Niệm (không dùng window.*).
// Quy trình:
// 1. Khởi tạo Context + Storage Adapter duy nhất
// 2. Chạy Feature Loader tự động nạp JS & CSS theo config/features.js
// 3. Yêu cầu đăng nhập & kiểm tra liên kết Gmail bảo mật (features/auth)
// 4. Khởi chạy giao diện chính (features/portfolio) với đúng tài khoản đã đăng nhập

import { ENABLED_FEATURES, FEATURE_MANIFEST } from '../config/features.js'
import { SECURITY_CONFIG } from '../config/security.js'
import { STORAGE_CONFIG } from '../config/storage.js'
import { createAppContext } from './context.js'
import { renderBrandLogoSvg } from './dom.js'
import { loadFeatures } from './featureLoader.js'
import { dismissHolidaySplash, showHolidaySplash } from '../features/splash/splash.js'
import { defaultStorage } from '../storage/storage.js'

function applyAllowedModesToDom(allowedModes) {
  if (!Array.isArray(allowedModes) || typeof document === 'undefined') return
  const allowedSet = new Set(allowedModes)
  const disabled = SECURITY_CONFIG.manageableModes.filter((m) => !allowedSet.has(m))
  document.documentElement.dataset.disabledModes = disabled.join(',')
  if (!allowedSet.has('studio')) {
    document.documentElement.classList.add('mode-disabled-studio')
  }
  if (!allowedSet.has('letters')) {
    document.documentElement.classList.add('mode-disabled-letters')
  }
  if (!allowedSet.has('themes')) {
    document.documentElement.classList.add('mode-disabled-themes')
  }
}

function withTimeout(promise, ms, fallback = null) {
  return new Promise((resolve) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      resolve(fallback)
    }, ms)
    Promise.resolve(promise)
      .then((val) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(val)
      })
      .catch(() => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(fallback)
      })
  })
}

function injectStylesheet(href, timeoutMs = 2500) {
  if (typeof document === 'undefined') return Promise.resolve()
  const existing = document.querySelector(`link[data-dynamic-css="${href}"]`)
  if (existing) return Promise.resolve()
  return new Promise((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(finish, timeoutMs)
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = href
    link.dataset.dynamicCss = href
    link.addEventListener('load', finish, { once: true })
    link.addEventListener('error', finish, { once: true })
    document.head.appendChild(link)
  })
}

function renderAdminShellState(root, { heading, message, showRetry = false }) {
  root.innerHTML = `<div style="min-height:100vh;display:grid;place-items:center;padding:24px;background:#0c0c0e;color:#f6f0e2;font-family:'Be Vietnam Pro',system-ui,sans-serif;text-transform:none;letter-spacing:0">
    <div style="width:min(460px,100%);padding:32px 28px;border-radius:20px;background:#151519;border:1px solid rgba(246,240,226,0.16);display:grid;gap:14px;justify-items:center;text-align:center">
      ${renderBrandLogoSvg({ size: 42, color: '#fff2a9', title: 'Lưu Kỷ Niệm' })}
      <h1 style="margin:0;font-size:1.25rem;line-height:1.35;font-weight:700;color:#fffdf4">${heading}</h1>
      <p style="margin:0;font-size:0.92rem;line-height:1.58;color:#b8b2a6">${message}</p>
      ${
        showRetry
          ? `<div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-top:6px">
               <button type="button" data-admin-shell-retry style="min-height:40px;padding:0 18px;border-radius:10px;border:0;background:#ff5b36;color:#140905;font:600 14px/1 'Be Vietnam Pro',sans-serif;text-transform:none;cursor:pointer">Tải lại</button>
               <button type="button" data-admin-shell-home style="min-height:40px;padding:0 18px;border-radius:10px;border:1px solid rgba(246,240,226,0.28);background:#1c1c22;color:#f6f0e2;font:600 14px/1 'Be Vietnam Pro',sans-serif;text-transform:none;cursor:pointer">Về trang chủ</button>
             </div>`
          : ''
      }
    </div>
  </div>`
  if (showRetry) {
    root.querySelector('[data-admin-shell-retry]')?.addEventListener('click', () => {
      globalThis.location?.reload()
    })
    root.querySelector('[data-admin-shell-home]')?.addEventListener('click', () => {
      document.documentElement.classList.remove('is-admin-workspace')
      root.remove()
      globalThis.location?.assign?.('./')
    })
  }
}

async function mountAdminWorkspace(context, user = null, { preVerified = false } = {}) {
  dismissHolidaySplash({ immediate: true })
  document.documentElement.classList.remove('has-active-splash', 'has-auth-gate', 'is-guest-trial', 'is-maintenance-mode')
  document.documentElement.classList.add('is-admin-workspace')
  const maint = document.getElementById('maintenance-gate')
  if (maint) maint.remove()
  let root = document.getElementById('admin-root')
  if (!root) {
    root = document.createElement('div')
    root.id = 'admin-root'
    root.className = 'admin-root'
    document.body.appendChild(root)
  }
  renderAdminShellState(root, {
    heading: 'Đang mở bảng Quản trị…',
    message: 'Đang xác thực quyền Quản trị viên và tải dữ liệu vận hành từ máy chủ.',
  })
  try {
    const [, adminMod] = await Promise.all([
      injectStylesheet('./features/admin/admin.css'),
      import('../features/admin/admin.js'),
    ])
    if (typeof adminMod?.mountAdminDashboard !== 'function') {
      throw new Error('Không tìm thấy hàm khởi chạy bảng Quản trị.')
    }
    await adminMod.mountAdminDashboard({
      root,
      user,
      preVerified,
      storage: context.storage,
      onSignOut: async () => {
        try {
          await context.storage.auth.signOut()
        } catch {
          // ignore
        }
        context.storage.setCloudSession?.({ enabled: false, uid: null })
        document.documentElement.classList.remove('is-admin-workspace')
        root.remove()
        globalThis.location?.reload()
      },
    })
  } catch (err) {
    console.error('Lỗi mở trang Quản trị:', err)
    renderAdminShellState(root, {
      heading: 'Không thể tải bảng Quản trị',
      message: 'Đã xảy ra sự cố kết nối hoặc tải giao diện quản trị. Vui lòng thử tải lại trang hoặc quay về trang chủ.',
      showRetry: true,
    })
  }
}

function renderMaintenanceGate(message, onAdminSignIn) {
  dismissHolidaySplash({ immediate: true })
  document.documentElement.classList.remove('has-active-splash', 'has-auth-gate', 'is-guest-trial')
  document.documentElement.classList.add('is-maintenance-mode')
  let el = document.getElementById('maintenance-gate')
  if (!el) {
    el = document.createElement('section')
    el.id = 'maintenance-gate'
    el.className = 'maintenance-gate'
    el.setAttribute('role', 'region')
    el.setAttribute('aria-label', 'Thông báo bảo trì hệ thống')
    document.body.appendChild(el)
  }
  const safeMsg = String(message || '').trim() || 'Hệ thống đang được nâng cấp & hoàn thiện, vui lòng quay lại sau.'
  el.innerHTML = `<div class="maint-card">
    ${renderBrandLogoSvg({ size: 48, color: '#fff2a9', title: 'Lưu Kỷ Niệm' })}
    <p class="maint-eyebrow">Lưu Kỷ Niệm · LuuKyNiem.com</p>
    <h1>Đang bảo trì &amp; nâng cấp</h1>
    <p class="maint-msg" data-maint-msg></p>
    <p class="maint-status" role="status" data-maint-status></p>
    <button type="button" class="maint-signin-btn" data-maint-google-login>
      Đăng nhập bằng Google
    </button>
  </div>`
  const msgEl = el.querySelector('[data-maint-msg]')
  if (msgEl) msgEl.textContent = safeMsg
  const btn = el.querySelector('[data-maint-google-login]')
  const statusEl = el.querySelector('[data-maint-status]')
  btn?.addEventListener('click', async () => {
    if (statusEl) {
      statusEl.textContent = 'Đang xác thực tài khoản…'
      statusEl.classList.remove('is-error')
    }
    btn.disabled = true
    try {
      await onAdminSignIn(statusEl)
    } finally {
      btn.disabled = false
    }
  })
}

async function startApp() {
  const decodeRoutePart = (val) => {
    try {
      return decodeURIComponent(String(val || ''))
    } catch {
      return String(val || '')
    }
  }
  const normalizedPathname = decodeRoutePart(globalThis.location?.pathname).replace(/\/+/g, '/')
  const normalizedHash = decodeRoutePart(globalThis.location?.hash)
  if (
    /^\/(?:admin(?:\.html)?|quantri99)(?:\/|$)/i.test(normalizedPathname) ||
    /^#(?:admin|quantri99)(?:\/|$)/i.test(normalizedHash)
  ) {
    dismissHolidaySplash({ immediate: true })
    document.documentElement.classList.remove('has-active-splash', 'has-auth-gate', 'is-admin-workspace', 'is-maintenance-mode')
    const main = document.querySelector('main')
    if (main) {
      main.innerHTML = `<div class="lost">
        <h1>404 — Không tìm thấy trang</h1>
        <p class="copy">Đường dẫn bạn truy cập không tồn tại.</p>
        <a href="./" class="action">Quay về trang chủ →</a>
      </div>`
    }
    document.title = '404 — Không tìm thấy trang'
    return
  }
  const initialParams = new URLSearchParams(globalThis.location?.search || '')
  const initialPublicId = String(initialParams.get('id') || '').trim()
  if (initialPublicId) {
    document.documentElement.classList.add('is-public-guest-view')
    dismissHolidaySplash({ immediate: true })
  } else {
    // Khởi chạy màn hình chờ & nạp ảnh nền ngay khung hình đầu tiên, không chờ mạng Firestore/Auth
    showHolidaySplash()
  }

  const context = createAppContext({
    storage: defaultStorage,
    config: {
      storage: STORAGE_CONFIG,
      features: ENABLED_FEATURES,
    },
  })

  await loadFeatures(context, {
    features: ENABLED_FEATURES,
    manifest: FEATURE_MANIFEST,
  })

  // Đăng ký trình kích hoạt trang Quản trị khi auth xác thực thành công quyền server-side Admin
  context.registerService('adminPortal', {
    open: (user, opts) => mountAdminWorkspace(context, user, opts),
  })

  // Đọc cấu hình công khai (bao gồm khóa bảo trì siteLocked & chế độ thu phí billingEnabled)
  let siteCfg = null
  if (defaultStorage.siteConfig?.getPublicConfig) {
    siteCfg = await withTimeout(defaultStorage.siteConfig.getPublicConfig(), 3500, null)
  }

  // Nếu trình duyệt đã đăng nhập Google Admin hợp lệ -> mở thẳng bảng Quản trị kể cả khi đang bảo trì
  if (defaultStorage.auth?.onAuthChange) {
    const firebaseUser = await withTimeout(
      new Promise((resolve) => {
        let settled = false
        let unsub = null
        defaultStorage.auth
          .onAuthChange((u) => {
            if (settled) return
            settled = true
            if (typeof unsub === 'function') unsub()
            resolve(u || null)
          })
          .then((fn) => {
            unsub = fn
            if (settled && typeof fn === 'function') fn()
          })
          .catch(() => {
            if (!settled) {
              settled = true
              resolve(null)
            }
          })
      }),
      6000,
      null,
    )
    if (firebaseUser) {
      const isGoogleProvider = (firebaseUser.providerData || []).some((p) => p.providerId === 'google.com')
      const isServerAdmin = isGoogleProvider
        ? await withTimeout(defaultStorage.admin.checkIsServerAdmin(), 4500, false)
        : false
      if (isServerAdmin) {
        defaultStorage.setCloudSession?.({ enabled: true, uid: firebaseUser.uid, isAdmin: true })
        context.state.isServerAdmin = true
        if (siteCfg?.siteLocked === true) {
          await mountAdminWorkspace(context, firebaseUser, { preVerified: true })
          return
        }
      }
    }
  }

  // Chế độ khóa bảo trì toàn trang (vẫn giữ mở các link thiệp công khai ?id=... đang hoạt động)
  if (siteCfg?.siteLocked === true && !initialPublicId) {
    let initialMaintNotice = ''
    if (typeof defaultStorage.auth?.consumeGoogleRedirectResult === 'function') {
      const redirectRes = await withTimeout(defaultStorage.auth.consumeGoogleRedirectResult(), 4500, {
        user: null,
        pending: null,
        error: null,
      })
      if (redirectRes?.user) {
        const isGoogleRedirect = (redirectRes.user.providerData || []).some((p) => p?.providerId === 'google.com')
        const isServerAdmin = isGoogleRedirect
          ? await withTimeout(defaultStorage.admin.checkIsServerAdmin(), 4500, false)
          : false
        if (isServerAdmin) {
          defaultStorage.setCloudSession?.({ enabled: true, uid: redirectRes.user.uid, isAdmin: true })
          context.state.isServerAdmin = true
          await mountAdminWorkspace(context, redirectRes.user, { preVerified: true })
          return
        }
        await defaultStorage.auth.signOut().catch(() => {})
        initialMaintNotice =
          'Hệ thống đang bảo trì & hoàn thiện. Hiện tại chỉ Quản trị viên mới có thể truy cập.'
      } else if (redirectRes?.error) {
        initialMaintNotice =
          redirectRes.error?.code === 'auth/unauthorized-domain'
            ? 'Tên miền hiện tại chưa được cấp phép trong Firebase Authentication.'
            : 'Không thể xác thực Google lúc này. Vui lòng thử lại sau.'
      }
    }
    renderMaintenanceGate(siteCfg.maintenanceMessage, async (statusEl) => {
      try {
        const result = await defaultStorage.auth.signInWithGoogle({
          returnHash: globalThis.location?.hash || '',
        })
        if (result?.redirected) {
          if (statusEl) {
            statusEl.textContent = 'Đang chuyển tới trang đăng nhập Google…'
            statusEl.classList.remove('is-error')
          }
          return
        }
        const user = result
        const isGooglePopup = (user?.providerData || []).some((p) => p?.providerId === 'google.com')
        const isServerAdmin = isGooglePopup ? await defaultStorage.admin.checkIsServerAdmin() : false
        if (isServerAdmin) {
          defaultStorage.setCloudSession?.({ enabled: true, uid: user.uid, isAdmin: true })
          context.state.isServerAdmin = true
          await mountAdminWorkspace(context, user, { preVerified: true })
          return
        }
        await defaultStorage.auth.signOut().catch(() => {})
        if (statusEl) {
          statusEl.textContent = 'Hệ thống đang bảo trì & hoàn thiện. Hiện tại chỉ Quản trị viên mới có thể truy cập.'
          statusEl.classList.add('is-error')
        }
      } catch (err) {
        if (statusEl) {
          statusEl.textContent =
            err?.code === 'auth/popup-closed-by-user'
              ? 'Bạn đã đóng cửa sổ đăng nhập Google.'
              : err?.code === 'auth/popup-blocked'
                ? 'Trình duyệt đang chặn cửa sổ bật lên Google. Vui lòng cho phép popup hoặc mở ngoài khung xem trước.'
                : 'Không thể xác thực lúc này. Vui lòng thử lại sau.'
          statusEl.classList.add('is-error')
        }
      }
    })
    if (initialMaintNotice) {
      const statusEl = document.querySelector('[data-maint-status]')
      if (statusEl) {
        statusEl.textContent = initialMaintNotice
        statusEl.classList.add('is-error')
      }
    }
    return
  }

  const params = new URLSearchParams(globalThis.location?.search || '')
  const publicId = String(params.get('id') || '').trim()
  const portfolioFeature = context.getFeature('portfolio')

  if (publicId) {
    const authGate = document.getElementById('auth-gate')
    if (authGate) {
      authGate.hidden = true
      authGate.setAttribute('hidden', '')
    }
    document.documentElement.classList.remove('has-auth-gate', 'is-guest-trial')
    document.documentElement.classList.add('is-public-guest-view')

    let publicAlbum = null
    if (defaultStorage.publicPages?.getPublicAlbum) {
      publicAlbum = await withTimeout(defaultStorage.publicPages.getPublicAlbum(publicId), 4000, null)
    }

    const billingOn = siteCfg?.billingEnabled === true
    if (
      publicAlbum &&
      publicAlbum.status !== 'trash' &&
      publicAlbum.category !== 'solo' &&
      publicAlbum.shareMode !== 'private' &&
      (publicAlbum.isPaid === true || !billingOn) &&
      portfolioFeature &&
      typeof portfolioFeature.startGuestView === 'function'
    ) {
      context.state.guestView = { enabled: true, albumId: publicId, album: publicAlbum }
      await portfolioFeature.startGuestView(publicAlbum)
      return
    }

    const main = document.querySelector('main')
    if (main) {
      main.innerHTML = `<div class="lost">
        <h1>Trang kỷ niệm chưa mở chia sẻ công khai</h1>
        <p class="copy">Đường dẫn này không tồn tại, đang ở chế độ riêng tư, hoặc chưa được kích hoạt mở khóa chia sẻ công khai.</p>
        <a href="./" class="action">Về trang chủ LuuKyNiem.com →</a>
      </div>`
    }
    document.title = 'Chưa mở chia sẻ — Lưu Kỷ Niệm'
    return
  }

  const authFeature = context.getFeature('auth')
  let session = null
  if (authFeature && typeof authFeature.getInitialSession === 'function') {
    session = await authFeature.getInitialSession()
  }

  // Đồng bộ hạn mức & quyền mode từ xa nếu đã đăng nhập
  if (session && defaultStorage.admin) {
    try {
      const uid = session.uid || session.memberId || session.username
      const isCloudSession = session.isCloud !== false && Boolean(session.uid)
      const isServerAdmin = Boolean(defaultStorage.admin.isAdminSession?.())
      const shouldEnsureQuota = isServerAdmin || isCloudSession
      const quota = shouldEnsureQuota
        ? await withTimeout(
            defaultStorage.admin.ensureQuota?.({
              uid,
              username: session.username || uid,
              email: session.linkedGmail || session.email || '',
            }),
            2500,
            null,
          )
        : await withTimeout(defaultStorage.admin.getQuota?.(uid), 1500, null)
      if (quota?.status === 'trash' || quota?.status === 'suspended') {
        const lockMsg =
          quota.status === 'trash'
            ? 'Tài khoản này đang ở trạng thái Chờ xóa (30 ngày) và đã tạm khóa đăng nhập. Vui lòng liên hệ quản trị viên nếu muốn khôi phục.'
            : 'Tài khoản này hiện đang tạm khóa. Vui lòng liên hệ quản trị viên để được hỗ trợ.'
        if (authFeature?.signOut) {
          await authFeature.signOut({ notice: lockMsg, isError: true, openModal: true })
        }
        session = null
      } else {
        const allowedModes = Array.isArray(quota?.allowedModes)
          ? quota.allowedModes
          : [...SECURITY_CONFIG.manageableModes]
        context.state.userQuota = quota
        context.state.allowedModes = allowedModes
        applyAllowedModesToDom(allowedModes)

        if (shouldEnsureQuota && typeof globalThis.sessionStorage !== 'undefined') {
          const key = `skn_view_counted_${uid}`
          if (!globalThis.sessionStorage.getItem(key)) {
            globalThis.sessionStorage.setItem(key, '1')
            await withTimeout(defaultStorage.admin.recordTrafficView(uid), 2000, null)
          }
        }
      }
    } catch {
      // Giữ trải nghiệm ổn định khi offline
    }
  }

  // Trạng thái thanh Đăng ký / Đăng nhập trên header cho khách dùng thử
  const guestAuthBar = document.querySelector('[data-guest-auth-bar]')
  const syncGuestHeader = (activeSession) => {
    const isGuest = !activeSession
    document.documentElement.classList.toggle('is-guest-trial', isGuest)
    if (guestAuthBar) guestAuthBar.hidden = !isGuest
  }
  syncGuestHeader(session)
  context.on('auth:changed', (evt) => {
    syncGuestHeader(evt?.detail || null)
  })

  if (portfolioFeature && typeof portfolioFeature.start === 'function') {
    await portfolioFeature.start(session)
  }
}

startApp().catch((err) => {
  console.error('Lỗi khởi động Lưu Kỷ Niệm:', err)
})
