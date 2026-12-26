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

  const authFeature = context.getFeature('auth')
  let session = null
  if (authFeature && typeof authFeature.requireAuth === 'function') {
    session = await authFeature.requireAuth()
  }

  // Đồng bộ hạn mức & quyền mode từ xa (admin_quotas) và ghi nhận 1 lượt truy cập / phiên
  if (session && defaultStorage.admin) {
    try {
      const uid = session.uid || session.memberId || session.username
      const quota = await defaultStorage.admin.ensureQuota({
        uid,
        username: session.username || uid,
        email: session.linkedGmail || session.email || '',
      })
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
          await defaultStorage.admin.recordTrafficView(uid)
        }
      }
    } catch {
      // Giữ trải nghiệm ổn định khi offline
    }
  }

  const portfolioFeature = context.getFeature('portfolio')
  if (portfolioFeature && typeof portfolioFeature.start === 'function') {
    await portfolioFeature.start(session)
  }
}

startApp().catch((err) => {
  console.error('Lỗi khởi động Sổ Kỷ Niệm:', err)
})
