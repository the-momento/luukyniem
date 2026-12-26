// Cấu hình bảo mật trung tâm cho 3 lớp phòng thủ của Sổ Kỷ Niệm.
// Không đặt API secret hoặc khóa riêng tư ở file này (chỉ chứa Site Key công khai hoặc URL Worker).

export const SECURITY_CONFIG = Object.freeze({
  // Cloudflare Turnstile (để trống nếu chưa cấu hình — guard sẽ tự bỏ qua ở chế độ dev/local)
  turnstile: Object.freeze({
    siteKey: '',
    verifyEndpoint: '',
  }),

  // Firebase App Check (ReCaptcha Enterprise / v3 site key công khai)
  appCheck: Object.freeze({
    siteKey: '',
  }),

  // Danh sách UID tài khoản Admin bổ sung (kết hợp với custom claim admin === true trong Firebase Auth)
  // Lưu ý: Trên môi trường localProvider fallback, tài khoản demo 'm1' được xem là chủ sổ để kiểm thử.
  adminUids: Object.freeze([]),
  // Email Admin khởi tạo (chỉ dùng so khớp khi custom claim chưa được gắn trên Firebase console)
  adminEmails: Object.freeze(['huynh.van.chuong.hvc@gmail.com']),

  // Endpoint Worker gửi email OTP / mật khẩu mới & dọn rác quá hạn 30 ngày
  workers: Object.freeze({
    mailEndpoint: '',
    cleanupEndpoint: '',
  }),

  // Hạn mức mặc định thấp cho tài khoản mới đăng ký (chống spam/lạm dụng dung lượng)
  quotas: Object.freeze({
    defaultStorageLimitBytes: 52428800, // 50 MB
    defaultDailyUploadLimit: 20, // 20 lần tải lên / ngày
  }),

  // Giới hạn chống dò mật khẩu / spam thao tác
  rateLimits: Object.freeze({
    maxFailedAttempts: 5,
    lockoutMs: 5 * 60 * 1000, // 5 phút
    cooldownsMs: Object.freeze({
      register: 5000,
      login: 1200,
      createRoom: 3000,
      guestbook: 4000,
      upload: 1500,
      otpSend: 30000, // tối thiểu 30 giây giữa 2 lần gửi lại mã OTP
      otpVerify: 1000,
    }),
    maxOtpPerWindow: 5,
    otpWindowMs: 15 * 60 * 1000,
    otpExpiryMs: 5 * 60 * 1000, // OTP hết hạn sau 5 phút
  }),

  // Tự động đăng xuất trang Admin sau 20 phút không thao tác chuột/phím
  adminSessionTimeoutMs: 20 * 60 * 1000,

  // Thời gian lưu trữ thùng rác trước khi được phép dọn dẹp có kiểm soát
  trashRetentionDays: 30,

  // Danh sách các mode tính năng có thể bật/tắt từ xa trong admin_quotas
  manageableModes: Object.freeze([
    'editorial',
    'grids',
    'proofs',
    'spreads',
    'letters',
    'circle',
    'studio',
    'themes',
  ]),
})

export function isTurnstileEnabled() {
  return Boolean(SECURITY_CONFIG.turnstile.siteKey && SECURITY_CONFIG.turnstile.siteKey.trim())
}

export function isAppCheckEnabled() {
  return Boolean(SECURITY_CONFIG.appCheck.siteKey && SECURITY_CONFIG.appCheck.siteKey.trim())
}

export function isMailWorkerConfigured() {
  return Boolean(SECURITY_CONFIG.workers.mailEndpoint && SECURITY_CONFIG.workers.mailEndpoint.trim())
}

export function isCleanupWorkerConfigured() {
  return Boolean(
    SECURITY_CONFIG.workers.cleanupEndpoint && SECURITY_CONFIG.workers.cleanupEndpoint.trim(),
  )
}

export function isAdminIdentity(user) {
  if (!user) return false
  if (user.isAdmin === true || user.customClaims?.admin === true) return true
  const uid = String(user.uid || user.memberId || '').trim()
  if (uid && SECURITY_CONFIG.adminUids.includes(uid)) return true
  const email = String(user.email || user.linkedGmail || '').trim().toLowerCase()
  if (
    email &&
    user.gmailVerified !== false &&
    SECURITY_CONFIG.adminEmails.some((e) => e.toLowerCase() === email)
  ) {
    return true
  }
  return false
}
