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

  const params = new URLSearchParams(globalThis.location?.search || '')
  const publicId = String(params.get('id') || '').trim()
  const portfolioFeature = context.getFeature('portfolio')

  if (publicId) {
    const authGate = document.getElementById('auth-gate')
    if (authGate) {
      authGate.hidden = true
      authGate.setAttribute('hidden', '')
    }
    document.documentElement.classList.remove('has-auth-gate')
    document.documentElement.classList.add('is-public-guest-view')

    let publicAlbum = null
    let siteCfg = null
    if (defaultStorage.siteConfig?.getPublicConfig) {
      siteCfg = await withTimeout(defaultStorage.siteConfig.getPublicConfig(), 2500, null)
    }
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
  if (authFeature && typeof authFeature.requireAuth === 'function') {
    try {
      session = await authFeature.requireAuth()
    } catch (err) {
      console.error('Lỗi khởi tạo đăng nhập:', err)
      if (typeof authFeature.openLoginModal === 'function') {
        authFeature.openLoginModal()
      }
      return
    }
  }

  // Đồng bộ hạn mức & quyền mode từ xa (admin_quotas) và ghi nhận 1 lượt truy cập / phiên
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
          await authFeature.signOut({ notice: lockMsg, isError: true })
        }
        return
      }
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
    } catch {
      // Giữ trải nghiệm ổn định khi offline
    }
  }

  if (portfolioFeature && typeof portfolioFeature.start === 'function') {
    await portfolioFeature.start(session)
  }
}

startApp().catch((err) => {
  console.error('Lỗi khởi động Sổ Kỷ Niệm:', err)
})
