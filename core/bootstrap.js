// Điểm khởi động ES Module duy nhất của Sổ Kỷ Niệm (không dùng window.*).
// Quy trình:
// 1. Khởi tạo Context + Storage Adapter duy nhất
// 2. Chạy Feature Loader tự động nạp JS & CSS theo config/features.js
// 3. Yêu cầu đăng nhập & kiểm tra liên kết Gmail bảo mật (features/auth)
// 4. Khởi chạy giao diện chính (features/portfolio) với đúng tài khoản đã đăng nhập

import { ENABLED_FEATURES, FEATURE_MANIFEST } from '../config/features.js'
import { SECURITY_CONFIG } from '../config/security.js'
import { STORAGE_CONFIG } from '../config/storage.js'
import { createAppContext } from './context.js'
import { loadFeatures } from './featureLoader.js'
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

function injectStylesheet(href) {
  if (typeof document === 'undefined') return
  if (document.querySelector(`link[data-dynamic-css="${href}"]`)) return
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = href
  link.dataset.dynamicCss = href
  document.head.appendChild(link)
}

async function mountAdminWorkspace(context, user = null) {
  document.documentElement.classList.remove('has-auth-gate', 'is-guest-trial', 'is-maintenance-mode')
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
  injectStylesheet('./features/admin/admin.css')
  const adminMod = await import('../features/admin/admin.js')
  if (typeof adminMod.mountAdminDashboard === 'function') {
    await adminMod.mountAdminDashboard({
      root,
      user,
      storage: context.storage,
      onSignOut: async () => {
        try {
          await context.storage.auth.signOut()
        } catch {
          // ignore
        }
        context.storage.setCloudSession?.({ enabled: false, uid: null })
        globalThis.location?.reload()
      },
    })
  }
}

function renderMaintenanceGate(message, onAdminSignIn) {
  document.documentElement.classList.add('is-maintenance-mode')
  document.documentElement.classList.remove('has-auth-gate', 'is-guest-trial')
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
    <img src="./mark.svg" alt="Sổ Kỷ Niệm" width="48" height="48" />
    <p class="maint-eyebrow">Sổ Kỷ Niệm · LuuKyNiem.com</p>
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
    open: (user) => mountAdminWorkspace(context, user),
  })

  // Đọc cấu hình công khai (bao gồm khóa bảo trì siteLocked & chế độ thu phí billingEnabled)
  let siteCfg = null
  if (defaultStorage.siteConfig?.getPublicConfig) {
    siteCfg = await withTimeout(defaultStorage.siteConfig.getPublicConfig(), 2500, null)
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
      2000,
      null,
    )
    if (firebaseUser) {
      const isServerAdmin = await withTimeout(defaultStorage.admin.checkIsServerAdmin(), 2500, false)
      if (isServerAdmin) {
        defaultStorage.setCloudSession?.({ enabled: true, uid: firebaseUser.uid })
        await mountAdminWorkspace(context, firebaseUser)
        return
      }
    }
  }

  // Chế độ khóa bảo trì toàn trang
  if (siteCfg?.siteLocked === true) {
    renderMaintenanceGate(siteCfg.maintenanceMessage, async (statusEl) => {
      try {
        const user = await defaultStorage.auth.signInWithGoogle()
        const isServerAdmin = await defaultStorage.admin.checkIsServerAdmin()
        if (isServerAdmin) {
          defaultStorage.setCloudSession?.({ enabled: true, uid: user.uid })
          await mountAdminWorkspace(context, user)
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
              : 'Không thể xác thực lúc này. Vui lòng thử lại sau.'
          statusEl.classList.add('is-error')
        }
      }
    })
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
    document.title = 'Chưa mở chia sẻ — Sổ Kỷ Niệm'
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
      const quota = await withTimeout(
        defaultStorage.admin.ensureQuota({
          uid,
          username: session.username || uid,
          email: session.linkedGmail || session.email || '',
        }),
        2500,
        null,
      )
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

        if (typeof globalThis.sessionStorage !== 'undefined') {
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
  console.error('Lỗi khởi động Sổ Kỷ Niệm:', err)
})
