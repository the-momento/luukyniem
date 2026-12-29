// Feature Auth: Trang đăng nhập Lưu Kỷ Niệm (Google/Gmail hoặc tài khoản riêng)
// & bắt buộc liên kết Gmail để bảo mật tài khoản và tìm/liên kết tài khoản khác theo Gmail/tên đăng nhập.

import { generateSecureId, verifyPasswordPbkdf2 } from '../../core/crypto.js'
import { escapeHtml, renderBrandLogoSvg, sanitizeUrl } from '../../core/dom.js'
import {
  clearFailedAttempts,
  enforceActionGuard,
  formatRemainingMs,
  recordFailedAttempt,
} from '../../core/guard.js'
import { isGmailAddress, normalizeEmail, normalizeUsername } from '../../storage/providers/firebaseProvider.js'
import { CURRENT_TERMS_VERSION, renderLegalLinksRow } from '../legal/legal.js'

const LOCAL_ACCOUNTS_KEY = 'skn_local_accounts_v1'
const LOCAL_SESSION_KEY = 'skn_active_session_v1'

async function hashPasswordWithSalt(password, saltHex) {
  const enc = new TextEncoder()
  const keyMat = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(String(password)),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  )
  const bits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(saltHex),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMat,
    256,
  )
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function randomHex(byteLen = 12) {
  const arr = globalThis.crypto.getRandomValues(new Uint8Array(byteLen))
  return [...arr].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function validateAccountInput({ mode, username, displayName, password, gmail, termsAccepted }) {
  const cleanUser = normalizeUsername(username)
  const cleanEmail = normalizeEmail(gmail)
  const cleanName = String(displayName || '').trim()

  if (mode === 'register') {
    if (cleanName.length < 1) return 'Vui lòng nhập tên hiển thị của bạn.'
    if (cleanUser.length < 3) return 'Tên đăng nhập cần ít nhất 3 ký tự (chữ không dấu, số, _ hoặc .).'
    if (String(password || '').length < 6) return 'Mật khẩu cần ít nhất 6 ký tự.'
    if (cleanEmail && !isGmailAddress(cleanEmail)) {
      return 'Vui lòng nhập đúng địa chỉ @gmail.com để liên kết bảo mật (hoặc để trống và liên kết sau).'
    }
    if (termsAccepted === false) {
      return 'Vui lòng tích chọn đồng ý Điều khoản sử dụng & Chính sách bảo vệ dữ liệu cá nhân của LuuKyNiem.com.'
    }
    return ''
  }

  const rawId = String(username || '').trim()
  if (!rawId) return 'Vui lòng nhập tên đăng nhập hoặc Gmail.'
  if (String(password || '').length < 1) return 'Vui lòng nhập mật khẩu.'
  return ''
}

export function isGmailSecuritySatisfied(session) {
  if (!session) return false
  return Boolean(session.gmailVerified && isGmailAddress(session.linkedGmail || session.email || ''))
}

function googleIconSvg() {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M23.5 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64z"/>
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24z"/>
    <path fill="#FBBC05" d="M5.29 14.3a7.17 7.17 0 0 1 0-4.6V6.6H1.29a12 12 0 0 0 0 10.8l4-3.1z"/>
    <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.6 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.6l4 3.1C6.23 6.86 8.88 4.75 12 4.75z"/>
  </svg>`
}

function buildStepperMarkup(step) {
  const labels = ['1. Gmail', '2. Mã OTP', '3. Cấp mới', '4. Hoàn tất']
  return `<div class="auth-stepper" aria-label="Tiến trình khôi phục mật khẩu">
    ${labels
      .map((label, idx) => {
        const num = idx + 1
        const cls = num < step ? ' is-done' : num === step ? ' is-active' : ''
        return `<div class="auth-step${cls}">${label}</div>`
      })
      .join('')}
  </div>`
}

function buildForgotPasswordMarkup({
  sent = false,
  googleOnly = false,
  email = '',
  resendWaitSec = 0,
  status = '',
  isError = false,
}) {
  const googleHintBtn = `<button type="button" class="auth-f8-btn is-google" style="margin-top:10px" data-auth-google>
    ${googleIconSvg()}
    <span>Tiếp tục với Google</span>
  </button>`
  const body = googleOnly
    ? `<div class="auth-reset-done">
        <strong>Tài khoản này chưa có mật khẩu</strong>
        <span>Email <strong>${escapeHtml(email)}</strong> hiện chỉ đăng nhập bằng Google và chưa từng tạo mật khẩu riêng, nên hệ thống không gửi email đặt lại mật khẩu. Hãy bấm nút bên dưới để đăng nhập ngay bằng Google.</span>
        <small style="opacity:0.84">Sau khi đăng nhập Google, bạn có thể xem thông tin bảo mật trong mục Tài khoản.</small>
      </div>
      ${googleHintBtn}
      <button type="button" class="auth-secondary-btn" style="margin-top:12px" data-auth-back-login>← Quay lại đăng nhập</button>`
    : sent
      ? `<div class="auth-reset-done">
          <strong>Đã gửi yêu cầu đặt lại mật khẩu!</strong>
          <span>Nếu email <strong>${escapeHtml(email)}</strong> đã đăng ký bằng mật khẩu trên Lưu Kỷ Niệm, một liên kết đặt lại mật khẩu từ Firebase đã được gửi vào hộp thư của bạn.</span>
          <span>Vui lòng kiểm tra cả thư mục <strong>Rác (Spam)</strong> hoặc <strong>Quảng cáo</strong> và bấm vào liên kết để tự đặt mật khẩu mới.</span>
          <small style="opacity:0.82">Nếu trước đó bạn đăng ký bằng nút Google, tài khoản sẽ không có mật khẩu riêng — hãy bấm nút bên dưới để vào bằng Google.</small>
        </div>
        ${googleHintBtn}
        <div class="auth-otp-meta" style="margin-top:12px">
          <span>Chưa nhận được email?</span>
          <button type="button" class="auth-text-link" data-auth-resend-reset ${resendWaitSec > 0 ? 'disabled' : ''}>
            ${resendWaitSec > 0 ? `Gửi lại (${resendWaitSec}s)` : 'Gửi lại liên kết'}
          </button>
        </div>
        <button type="button" class="auth-secondary-btn" style="margin-top:12px" data-auth-back-login>
          ← Quay lại Đăng nhập
        </button>`
      : `<form class="auth-form" data-auth-forgot-email>
          <label class="auth-field">
            <span>Email đã đăng ký tài khoản *</span>
            <input type="email" name="gmail" required autocomplete="email" value="${escapeHtml(email)}" placeholder="tenban@gmail.com" />
            <small>Hệ thống sẽ gửi liên kết đặt lại mật khẩu qua email (Firebase). Nếu bạn đăng nhập bằng Google, hãy dùng nút “Tiếp tục với Google”.</small>
          </label>
          <button type="submit" class="auth-submit-btn">Gửi liên kết đặt lại mật khẩu</button>
        </form>
        ${googleHintBtn}
        <button type="button" class="auth-secondary-btn" style="margin-top:12px" data-auth-back-login>← Quay lại đăng nhập</button>`

  return `<div class="auth-card">
    <p class="auth-card-eyebrow">Khôi phục tài khoản</p>
    <h2>Quên mật khẩu</h2>
    ${body}
    <p class="auth-status${isError ? ' is-error' : ''}" role="status" data-auth-status>${escapeHtml(status)}</p>
  </div>`
}

function buildResetConfirmMarkup({
  phase = 'verifying',
  email = '',
  status = '',
  isError = false,
}) {
  let body = ''
  if (phase === 'verifying') {
    body = `<p class="auth-card-sub">Đang xác minh liên kết đặt lại mật khẩu của bạn…</p>`
  } else if (phase === 'ready') {
    body = `<form class="auth-form" data-auth-reset-confirm>
      <p class="auth-card-sub" style="margin-bottom:4px">
        Đặt mật khẩu mới cho tài khoản <strong>${escapeHtml(email)}</strong>.
      </p>
      <label class="auth-field">
        <span>Mật khẩu mới *</span>
        <input type="password" name="newPassword" required minlength="6" autocomplete="new-password" placeholder="Tối thiểu 6 ký tự" />
      </label>
      <label class="auth-field">
        <span>Nhập lại mật khẩu mới *</span>
        <input type="password" name="confirmPassword" required minlength="6" autocomplete="new-password" placeholder="Nhập lại mật khẩu mới" />
      </label>
      <button type="submit" class="auth-submit-btn">Lưu mật khẩu mới</button>
    </form>`
  } else if (phase === 'done') {
    body = `<div class="auth-reset-done">
      <strong>Đổi mật khẩu thành công!</strong>
      <span>Bạn đã có thể đăng nhập bằng mật khẩu mới cho tài khoản <strong>${escapeHtml(email)}</strong>.</span>
    </div>
    <button type="button" class="auth-submit-btn" style="margin-top:14px" data-auth-back-login>
      Đăng nhập ngay
    </button>`
  } else {
    body = `<div class="auth-reset-done">
      <strong>Liên kết đã hết hạn hoặc đã được sử dụng</strong>
      <span>Một số ứng dụng email hoặc trình duyệt có thể tự quét trước đường dẫn. Bạn hãy bấm gửi lại liên kết mới và mở trực tiếp trên trình duyệt.</span>
    </div>
    <button type="button" class="auth-submit-btn" style="margin-top:14px" data-auth-forgot-open>
      Gửi lại liên kết đặt lại mật khẩu
    </button>
    <button type="button" class="auth-secondary-btn" style="margin-top:10px" data-auth-back-login>
      ← Quay lại đăng nhập
    </button>`
  }

  return `<div class="auth-card">
    <p class="auth-card-eyebrow">Bảo mật tài khoản</p>
    <h2>Đặt lại mật khẩu</h2>
    ${body}
    <p class="auth-status${isError ? ' is-error' : ''}" role="status" data-auth-status>${escapeHtml(status)}</p>
  </div>`
}

function buildAuthMarkup({
  mode = 'login',
  showForm = false,
  status = '',
  isError = false,
  session = null,
  resetState = null,
} = {}) {
  const needsGmailLink = Boolean(session && !isGmailSecuritySatisfied(session))
  const closeBtn = needsGmailLink
    ? ''
    : '<button type="button" class="auth-modal-close" data-auth-close aria-label="Đóng">×</button>'

  if (needsGmailLink) {
    return `<div class="auth-modal-card">
      ${closeBtn}
      <div class="auth-modal-brand">
        ${renderBrandLogoSvg({ size: 38, color: '#fff2a9' })}
        <span>Lưu Kỷ Niệm</span>
      </div>
      <h2>Liên kết Gmail bảo mật</h2>
      <p class="auth-card-sub">
        Tài khoản <strong>${escapeHtml(session.displayName)} (${escapeHtml(session.username || '')})</strong> chưa liên kết Gmail. Hãy liên kết Gmail để bảo vệ tài khoản và mở khóa kết nối.
      </p>
      <div class="auth-link-box">
        <button type="button" class="auth-google-btn" data-auth-link-google>
          ${googleIconSvg()}
          <span>Liên kết nhanh bằng Google / Gmail</span>
        </button>
        <div class="auth-divider">hoặc nhập Gmail xác nhận</div>
        <form class="auth-form" data-auth-link-form>
          <label class="auth-field">
            <span>Địa chỉ Gmail liên kết *</span>
            <input type="email" name="gmail" required autocomplete="email" placeholder="tenban@gmail.com" />
          </label>
          <button type="submit" class="auth-submit-btn">Lưu &amp; Liên kết Gmail</button>
        </form>
        <button type="button" class="auth-secondary-btn" data-auth-continue-limited>
          Tạm vào chỉ xem ngăn Bản thân (riêng tư)
        </button>
        <button type="button" class="auth-secondary-btn" data-auth-logout>
          Đăng xuất / đổi tài khoản khác
        </button>
      </div>
      <p class="auth-status${isError ? ' is-error' : ''}" role="status" data-auth-status>${escapeHtml(status)}</p>
    </div>`
  }

  if (mode === 'forgot') {
    return `<div class="auth-modal-card">
      ${closeBtn}
      <div class="auth-modal-brand">
        ${renderBrandLogoSvg({ size: 36, color: '#fff2a9' })}
        <span>Lưu Kỷ Niệm</span>
      </div>
      ${buildForgotPasswordMarkup({ ...(resetState || {}), status, isError })}
    </div>`
  }

  if (mode === 'resetConfirm') {
    return `<div class="auth-modal-card">
      ${closeBtn}
      <div class="auth-modal-brand">
        ${renderBrandLogoSvg({ size: 36, color: '#fff2a9' })}
        <span>Lưu Kỷ Niệm</span>
      </div>
      ${buildResetConfirmMarkup({ ...(resetState || {}), status, isError })}
    </div>`
  }

  if (mode === 'register') {
    return `<div class="auth-modal-card">
      ${closeBtn}
      <div class="auth-modal-brand">
        ${renderBrandLogoSvg({ size: 40, color: '#fff2a9' })}
        <span>Lưu Kỷ Niệm</span>
      </div>
      <h2>Đăng ký tài khoản Lưu Kỷ Niệm</h2>
      <p class="auth-card-sub">
        Tạo không gian lưu giữ kỷ niệm riêng tư, đồng bộ mọi thiết bị và tạo mã QR chia sẻ khi cần.
      </p>
      ${
        showForm
          ? `<button type="button" class="auth-back-link" data-auth-back-options>← Quay lại chọn cách đăng ký</button>
             <form class="auth-form" data-auth-form="register">
               <label class="auth-field">
                 <span>Tên hiển thị *</span>
                 <input type="text" name="displayName" required maxlength="40" autocomplete="name" placeholder="Ví dụ: An, Bình, Chi…" />
               </label>
               <label class="auth-field">
                 <span>Tên đăng nhập *</span>
                 <input type="text" name="username" required minlength="3" maxlength="32" autocomplete="username" placeholder="ví dụ: minhan_2026" />
               </label>
               <label class="auth-field">
                 <span>Mật khẩu *</span>
                 <input type="password" name="password" required minlength="6" autocomplete="new-password" placeholder="Tối thiểu 6 ký tự" />
               </label>
               <label class="auth-field">
                 <span>Gmail liên kết bảo mật (nên nhập ngay)</span>
                 <input type="email" name="gmail" autocomplete="email" placeholder="tenban@gmail.com" />
               </label>
               <label class="auth-terms-row">
                 <input type="checkbox" name="acceptTerms" value="1" required data-auth-terms-check />
                 <span>
                   Tôi đã đọc và đồng ý với
                   <button type="button" class="skn-inline-link" data-open-legal="terms">Điều khoản sử dụng</button>
                   &amp;
                   <button type="button" class="skn-inline-link" data-open-legal="privacy">Chính sách bảo vệ dữ liệu cá nhân</button>
                   của LuuKyNiem.com.
                 </span>
               </label>
               <button type="submit" class="auth-submit-btn" data-auth-register-submit disabled>Đăng ký &amp; Vào sổ</button>
             </form>`
          : `<div class="auth-f8-options">
               <button type="button" class="auth-f8-btn is-google" data-auth-google>
                 ${googleIconSvg()}
                 <span>Đăng ký với Google</span>
               </button>
               <button type="button" class="auth-f8-btn" data-auth-show-form="register">
                 <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                   <circle cx="12" cy="8" r="4" /><path d="M4 20c1.5-4 14.5-4 16 0" />
                 </svg>
                 <span>Sử dụng Email / Tên tài khoản</span>
               </button>
               <label class="auth-terms-row" style="margin-top:4px">
                 <input type="checkbox" data-auth-terms-preview checked />
                 <span>
                   Tôi đã đọc và đồng ý với
                   <button type="button" class="skn-inline-link" data-open-legal="terms">Điều khoản sử dụng</button>
                   &amp;
                   <button type="button" class="skn-inline-link" data-open-legal="privacy">Chính sách bảo vệ dữ liệu cá nhân</button>
                   của LuuKyNiem.com.
                 </span>
               </label>
             </div>`
      }
      <p class="auth-status${isError ? ' is-error' : ''}" role="status" data-auth-status>${escapeHtml(status)}</p>
      <p class="auth-switch-row">
        Bạn đã có tài khoản?
        <button type="button" class="auth-text-link is-strong" data-auth-tab="login">Đăng nhập</button>
      </p>
      <p class="auth-security-note">
        <strong>Lưu ý bảo mật:</strong> Mọi ảnh tải lên đều tự động xóa dữ liệu định vị EXIF/GPS ngay trên máy của bạn.
      </p>
      <div class="auth-legal-footer">
        ${renderLegalLinksRow()}
      </div>
    </div>`
  }

  return `<div class="auth-modal-card">
    ${closeBtn}
    <div class="auth-modal-brand">
      ${renderBrandLogoSvg({ size: 40, color: '#fff2a9' })}
      <span>Lưu Kỷ Niệm</span>
    </div>
    <h2>Đăng nhập vào Lưu Kỷ Niệm</h2>
    <p class="auth-card-sub">
      Đăng nhập để tiếp tục lưu giữ và quản lý các trang kỷ niệm của riêng bạn.
    </p>
    ${
      showForm
        ? `<button type="button" class="auth-back-link" data-auth-back-options>← Quay lại chọn cách đăng nhập</button>
           <form class="auth-form" data-auth-form="login">
             <label class="auth-field">
               <span>Tên đăng nhập hoặc Gmail *</span>
               <input type="text" name="identifier" required autocomplete="username" placeholder="minhan_2026 hoặc tenban@gmail.com" />
             </label>
             <label class="auth-field">
               <span>Mật khẩu *</span>
               <input type="password" name="password" required autocomplete="current-password" placeholder="Nhập mật khẩu" />
             </label>
             <div class="auth-forgot-row">
               <button type="button" class="auth-text-link" data-auth-forgot-open>Quên mật khẩu?</button>
             </div>
             <button type="submit" class="auth-submit-btn">Đăng nhập</button>
           </form>`
        : `<div class="auth-f8-options">
             <button type="button" class="auth-f8-btn is-google" data-auth-google>
               ${googleIconSvg()}
               <span>Đăng nhập với Google</span>
             </button>
             <button type="button" class="auth-f8-btn" data-auth-show-form="login">
               <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                 <circle cx="12" cy="8" r="4" /><path d="M4 20c1.5-4 14.5-4 16 0" />
               </svg>
               <span>Sử dụng Email / Tên tài khoản</span>
             </button>
           </div>
           <p class="auth-google-terms">
             Bằng việc tiếp tục với Google, bạn đồng ý với
             <button type="button" class="skn-inline-link" data-open-legal="terms">Điều khoản sử dụng</button>
             &amp;
             <button type="button" class="skn-inline-link" data-open-legal="privacy">Chính sách bảo mật</button>.
           </p>`
    }
    <p class="auth-status${isError ? ' is-error' : ''}" role="status" data-auth-status>${escapeHtml(status)}</p>
    <p class="auth-switch-row">
      Bạn chưa có tài khoản?
      <button type="button" class="auth-text-link is-strong" data-auth-tab="register">Đăng ký</button>
    </p>
    <div class="auth-forgot-row is-center">
      <button type="button" class="auth-text-link" data-auth-forgot-open>Quên mật khẩu?</button>
    </div>
    <div class="auth-legal-footer">
      ${renderLegalLinksRow()}
    </div>
  </div>`
}

export function init(context) {
  const storage = context?.storage
  let currentSession = null
  let currentMode = 'login'
  let showAuthForm = false
  let authGateEl = null
  let eventsBound = false
  let globalEventsBound = false
  let resolveGatePromise = null
  let otpIntervalId = null
  let resetUrlHandled = false
  let resetState = {
    sent: false,
    googleOnly: false,
    phase: 'verifying',
    oobCode: '',
    email: '',
    resendAvailableAt: 0,
    resendWaitSec: 0,
  }

  function stopOtpTimer() {
    if (otpIntervalId) {
      clearInterval(otpIntervalId)
      otpIntervalId = null
    }
  }

  function startOtpTimer() {
    stopOtpTimer()
    otpIntervalId = setInterval(() => {
      if (currentMode !== 'forgot' || !resetState.sent) {
        stopOtpTimer()
        return
      }
      const now = Date.now()
      resetState.resendWaitSec = Math.max(0, Math.ceil((resetState.resendAvailableAt - now) / 1000))
      const resendBtn = authGateEl?.querySelector('[data-auth-resend-reset]')
      if (resendBtn) {
        resendBtn.disabled = resetState.resendWaitSec > 0
        resendBtn.textContent =
          resetState.resendWaitSec > 0 ? `Gửi lại (${resetState.resendWaitSec}s)` : 'Gửi lại liên kết'
      }
      if (resetState.resendWaitSec <= 0) {
        stopOtpTimer()
      }
    }, 1000)
  }

  function resolveAccountNamespace(session) {
    if (!session) return null
    if (session.uid) return `uid_${session.uid}`
    if (session.username) return `local_${session.username}`
    if (session.memberId) return `member_${session.memberId}`
    return null
  }

  function applyAccountNamespace(session) {
    const ns = resolveAccountNamespace(session)
    storage?.setAccountNamespace?.(ns)
    return ns
  }

  async function readLocalAccounts() {
    const reader = storage?.getGlobalMeta || storage?.getMeta
    if (!reader) return []
    const list = await reader(LOCAL_ACCOUNTS_KEY, [])
    return Array.isArray(list) ? list : []
  }

  async function writeLocalAccounts(list) {
    const writer = storage?.setGlobalMeta || storage?.setMeta
    if (!writer) return
    await writer(LOCAL_ACCOUNTS_KEY, list)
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

  function writeSessionFallback(session) {
    try {
      if (typeof globalThis.localStorage === 'undefined') return
      if (!session) {
        globalThis.localStorage.removeItem(LOCAL_SESSION_KEY)
        return
      }
      // Chỉ lưu thông tin định danh phiên không chứa mật khẩu/hash/token bí mật
      const safeSnapshot = {
        uid: session.uid || '',
        username: session.username || '',
        displayName: session.displayName || '',
        email: session.email || '',
        linkedGmail: session.linkedGmail || '',
        gmailVerified: Boolean(session.gmailVerified),
        authProvider: session.authProvider || 'local',
        isCloud: Boolean(session.isCloud),
        memberId: session.memberId || '',
      }
      globalThis.localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(safeSnapshot))
    } catch {
      // Bỏ qua khi trình duyệt chặn localStorage
    }
  }

  function readSessionFallback() {
    try {
      if (typeof globalThis.localStorage === 'undefined') return null
      const raw = globalThis.localStorage.getItem(LOCAL_SESSION_KEY)
      if (!raw) return null
      const parsed = JSON.parse(raw)
      return parsed && typeof parsed === 'object' ? parsed : null
    } catch {
      return null
    }
  }

  async function saveSession(session) {
    currentSession = session
    if (context?.state) {
      context.state.currentUser = session
    }
    writeSessionFallback(session)
    const writer = storage?.setGlobalMeta || storage?.setMeta
    if (writer) {
      await withTimeout(writer(LOCAL_SESSION_KEY, session), 1500, null)
    }
    if (context?.emit) {
      context.emit('auth:changed', session)
    }
    return session
  }

  async function loadSavedSession() {
    const reader = storage?.getGlobalMeta || storage?.getMeta
    if (reader) {
      const saved = await withTimeout(reader(LOCAL_SESSION_KEY, null), 1500, undefined)
      if (saved !== undefined && saved !== null) return saved
    }
    return readSessionFallback()
  }

  async function ensureMemberForSession(session) {
    if (!storage?.getMembers || !session) return 'member-a'
    const members = await storage.getMembers()
    const match = members.find(
      (m) =>
        m.id === session.memberId ||
        (session.uid && m.uid === session.uid) ||
        (session.linkedGmail && m.gmail && m.gmail.toLowerCase() === session.linkedGmail.toLowerCase()) ||
        (session.username && m.username && m.username.toLowerCase() === session.username.toLowerCase()),
    )
    if (match) {
      const updated = members.map((m) =>
        m.id === match.id
          ? {
              ...m,
              name: session.displayName || m.name,
              gmail: session.linkedGmail || m.gmail || '',
              username: session.username || m.username || '',
              uid: session.uid || m.uid || '',
            }
          : m,
      )
      await storage.saveMembers(updated)
      await storage.setActiveMemberId(match.id)
      return match.id
    }

    const { member } = await storage.addMember({
      id: session.memberId || `member-${(session.uid || session.username || Date.now()).toString().slice(0, 12)}`,
      name: session.displayName || session.username || 'Bạn',
      code: (session.displayName || session.username || 'B').trim().charAt(0).toUpperCase(),
      role: 'Chủ trang',
      gmail: session.linkedGmail || '',
      username: session.username || '',
    })
    if (session.uid) {
      const nextMembers = await storage.getMembers()
      await storage.saveMembers(
        nextMembers.map((m) => (m.id === member.id ? { ...m, uid: session.uid } : m)),
      )
    }
    await storage.setActiveMemberId(member.id)
    return member.id
  }

  function ensureGateElement() {
    if (authGateEl && authGateEl.isConnected) return authGateEl
    authGateEl = document.getElementById('auth-gate')
    if (!authGateEl) {
      authGateEl = document.createElement('section')
      authGateEl.id = 'auth-gate'
      authGateEl.className = 'auth-gate'
      authGateEl.hidden = true
      authGateEl.setAttribute('hidden', '')
      authGateEl.setAttribute('aria-label', 'Đăng nhập Lưu Kỷ Niệm')
      document.body.prepend(authGateEl)
    }
    return authGateEl
  }

  function renderGate({ status = '', isError = false, session = null } = {}) {
    const el = ensureGateElement()
    try {
      const markup = buildAuthMarkup({
        mode: currentMode,
        showForm: showAuthForm,
        status,
        isError,
        session,
        resetState,
      })
      el.innerHTML = markup
    } catch {
      el.innerHTML = `<div class="auth-modal-card">
        <h2>Đăng nhập Lưu Kỷ Niệm</h2>
        <p class="auth-status is-error" role="status">${escapeHtml(status || 'Không thể dựng biểu mẫu đăng nhập.')}</p>
      </div>`
    }
    if (el.innerHTML.trim().length > 0) {
      el.removeAttribute('hidden')
      el.hidden = false
      document.documentElement.classList.add('has-auth-gate')
    }
  }

  function openAuthModal(mode = 'login', { status = '', isError = false, form = false } = {}) {
    bindEvents()
    stopOtpTimer()
    currentMode =
      mode === 'register'
        ? 'register'
        : mode === 'forgot'
          ? 'forgot'
          : mode === 'resetConfirm'
            ? 'resetConfirm'
            : 'login'
    showAuthForm = Boolean(form)
    renderGate({ status, isError })
  }

  function hideGate() {
    stopOtpTimer()
    if (authGateEl) {
      authGateEl.hidden = true
      authGateEl.setAttribute('hidden', '')
      authGateEl.innerHTML = ''
    }
    document.documentElement.classList.remove('has-auth-gate')
  }

  function finishGate(session) {
    hideGate()
    if (resolveGatePromise) {
      const done = resolveGatePromise
      resolveGatePromise = null
      done(session)
    }
  }

  async function syncFirebaseProfile(user, extra = {}) {
    if (!storage?.auth || !user) return null
    const isGoogle = (user.providerData || []).some((p) => p.providerId === 'google.com')
    const email = normalizeEmail(user.email || extra.linkedGmail || '')
    const displayName = String(user.displayName || extra.displayName || email.split('@')[0] || 'Thành viên').slice(0, 60)
    const username = normalizeUsername(extra.username || email.split('@')[0] || user.uid.slice(0, 10))
    const verifiedGmail = Boolean(user.emailVerified && isGmailAddress(email))

    let profile = null
    try {
      profile = await storage.auth.getUserProfile(user.uid)
    } catch {
      profile = null
    }
    try {
      const resolvedTermsAt = profile?.termsAcceptedAt || extra.termsAcceptedAt || ''
      const resolvedTermsVersion = profile?.termsVersion || extra.termsVersion || ''
      profile = await storage.auth.saveUserProfile({
        displayName: profile?.displayName || displayName,
        username: profile?.username || username,
        code: (profile?.displayName || displayName).charAt(0).toUpperCase(),
        role: profile?.role || 'Chủ trang',
        accent: profile?.accent || '#ff5b36',
        linkedGmail: verifiedGmail ? email : profile?.linkedGmail || extra.linkedGmail || '',
        gmailVerified: verifiedGmail || Boolean(profile?.gmailVerified && user.emailVerified),
        authProvider: isGoogle ? 'google' : 'password',
        ...(resolvedTermsAt ? { termsAcceptedAt: resolvedTermsAt } : {}),
        ...(resolvedTermsVersion ? { termsVersion: resolvedTermsVersion } : {}),
      })
      if (profile.linkedGmail && isGmailAddress(profile.linkedGmail)) {
        await storage.auth.registerDirectoryEntry(profile.linkedGmail, {
          kind: 'gmail',
          displayName: profile.displayName,
          code: profile.code,
          accent: profile.accent,
        })
      }
      if (profile.username) {
        await storage.auth.registerDirectoryEntry(profile.username, {
          kind: 'username',
          displayName: profile.displayName,
          code: profile.code,
          accent: profile.accent,
        })
      }
    } catch {
      // Keep working smoothly even if Firestore is temporarily unreachable
    }
    try {
      const providerIds = [
        ...new Set(
          (user.providerData || [])
            .map((p) => p?.providerId)
            .filter((id) => id === 'google.com' || id === 'password'),
        ),
      ]
      if (providerIds.length && typeof storage.auth?.syncAuthHint === 'function') {
        const hintEmails = [...new Set([normalizeEmail(user.email || ''), normalizeEmail(profile?.linkedGmail || '')].filter(Boolean))]
        for (const hintEmail of hintEmails) {
          await storage.auth.syncAuthHint({ email: hintEmail, providerIds })
        }
      }
    } catch {
      // Non-blocking: sign-in succeeds even if authHints rules are not yet published
    }

    const resolvedAdmin = Boolean(isGoogle && extra.isServerAdmin === true)
    const session = {
      uid: user.uid,
      username: profile?.username || username,
      displayName: profile?.displayName || displayName,
      email,
      linkedGmail: profile?.linkedGmail || (verifiedGmail ? email : ''),
      gmailVerified: Boolean(profile?.gmailVerified || verifiedGmail),
      authProvider: isGoogle ? 'google' : 'password',
      avatarUrl: profile?.avatarUrl || '',
      defaultPrivacy: ['private', 'linked', 'selected'].includes(profile?.defaultPrivacy)
        ? profile.defaultPrivacy
        : 'linked',
      isCloud: true,
      isAdmin: resolvedAdmin,
    }
    storage.setCloudSession?.({ enabled: true, uid: user.uid, isAdmin: resolvedAdmin })
    try {
      await storage.admin?.ensureQuota?.({
        uid: session.uid,
        username: session.username,
        email: session.linkedGmail || session.email || '',
      })
    } catch {
      // Non-blocking: admin_quotas sync retries on next login/boot
    }
    applyAccountNamespace(session)
    session.memberId = await ensureMemberForSession(session)
    await saveSession(session)
    return session
  }

  function formatGoogleAuthError(err, mode = 'login') {
    const code = String(err?.code || '')
    if (code === 'auth/popup-closed-by-user') {
      return 'Bạn đã đóng cửa sổ đăng nhập Google.'
    }
    if (code === 'auth/popup-blocked') {
      return 'Trình duyệt đang chặn cửa sổ bật lên Google. Vui lòng cho phép popup rồi thử lại.'
    }
    if (code === 'auth/credential-already-in-use') {
      return 'Gmail này đã gắn với tài khoản khác. Vui lòng chọn Gmail khác.'
    }
    if (code === 'auth/account-exists-with-different-credential') {
      return 'Email này đã được đăng ký bằng phương thức khác. Hãy đăng nhập bằng mật khẩu trước.'
    }
    if (code === 'auth/unauthorized-domain') {
      return 'Tên miền hiện tại chưa được cấp phép đăng nhập Google trên Firebase.'
    }
    return mode === 'link'
      ? 'Chưa liên kết được Gmail qua Google. Bạn có thể thử lại hoặc nhập Gmail thủ công bên dưới.'
      : 'Không thể đăng nhập bằng Google lúc này. Bạn có thể tạo tài khoản riêng hoặc thử lại.'
  }

  async function finalizeGoogleUser(user, extra = {}) {
    // Xác thực quyền Quản trị trực tiếp từ máy chủ Firestore (chỉ tài khoản Google)
    let isServerAdmin = false
    if (extra.action !== 'link') {
      const isGoogleProvider = (user?.providerData || []).some((p) => p.providerId === 'google.com')
      if (isGoogleProvider) {
        isServerAdmin = Boolean(await storage.admin?.checkIsServerAdmin?.())
      }
      if (isServerAdmin) {
        storage.setCloudSession?.({ enabled: true, uid: user.uid, isAdmin: true })
        if (context?.state) context.state.isServerAdmin = true
      }
    }
    const session = await syncFirebaseProfile(user, {
      isServerAdmin,
      termsAcceptedAt: extra.termsAcceptedAt || new Date().toISOString(),
      termsVersion: extra.termsVersion || CURRENT_TERMS_VERSION,
      ...(extra.username ? { username: extra.username } : {}),
      ...(extra.displayName ? { displayName: extra.displayName } : {}),
    })
    return { openedAdmin: false, session }
  }

  async function handleGoogleLogin() {
    renderGate({ status: 'Đang mở đăng nhập Google / Gmail…' })
    try {
      const result = await storage.auth.signInWithGoogle({
        termsAcceptedAt: new Date().toISOString(),
        termsVersion: CURRENT_TERMS_VERSION,
        returnHash: globalThis.location?.hash || '',
      })
      if (result?.redirected) {
        renderGate({ status: 'Đang chuyển tới trang đăng nhập Google…' })
        return
      }
      const { openedAdmin, session } = await finalizeGoogleUser(result, {
        action: 'login',
        termsAcceptedAt: new Date().toISOString(),
        termsVersion: CURRENT_TERMS_VERSION,
      })
      if (openedAdmin) return
      finishGate(session)
    } catch (err) {
      document.documentElement.classList.remove('is-admin-workspace')
      renderGate({
        status: formatGoogleAuthError(err, 'login'),
        isError: true,
      })
    }
  }

  async function checkAccountNotLocked(uid, fallbackMessage = '') {
    if (!storage?.admin?.getQuota || !uid) return true
    if (currentSession?.isCloud && !storage.admin?.isAdminSession?.()) return true
    try {
      const q = await storage.admin.getQuota(uid)
      if (q?.status === 'suspended' || q?.status === 'trash') {
        const msg =
          q.status === 'trash'
            ? 'Tài khoản này đang ở trạng thái Chờ xóa (30 ngày) và đã tạm khóa đăng nhập. Vui lòng liên hệ quản trị viên nếu muốn khôi phục.'
            : fallbackMessage ||
              'Tài khoản này đang tạm khóa. Vui lòng liên hệ quản trị viên.'
        renderGate({
          status: msg,
          isError: true,
        })
        return false
      }
    } catch {
      // Bỏ qua nếu offline
    }
    return true
  }

  async function handleLocalRegister({ displayName, username, password, gmail, termsAcceptedAt, termsVersion }) {
    const cleanUser = normalizeUsername(username)
    const cleanEmail = normalizeEmail(gmail)
    const accounts = await readLocalAccounts()
    if (accounts.some((a) => a.username === cleanUser)) {
      throw new Error('Tên đăng nhập này đã tồn tại.')
    }
    if (cleanEmail && accounts.some((a) => a.linkedGmail === cleanEmail)) {
      throw new Error('Địa chỉ Gmail này đã gắn với một tài khoản khác.')
    }
    const salt = randomHex(12)
    const passwordHash = await hashPasswordWithSalt(password, salt)
    const account = {
      id: generateSecureId('loc', 22),
      username: cleanUser,
      displayName: String(displayName || cleanUser).trim().slice(0, 60),
      salt,
      passwordHash,
      linkedGmail: cleanEmail,
      gmailVerified: Boolean(cleanEmail && isGmailAddress(cleanEmail)),
      authProvider: 'local',
      termsAcceptedAt: termsAcceptedAt || new Date().toISOString(),
      termsVersion: termsVersion || CURRENT_TERMS_VERSION,
      createdAt: Date.now(),
    }
    accounts.push(account)
    await writeLocalAccounts(accounts)
    const session = {
      uid: '',
      username: account.username,
      displayName: account.displayName,
      email: account.linkedGmail,
      linkedGmail: account.linkedGmail,
      gmailVerified: account.gmailVerified,
      authProvider: 'local',
      isCloud: false,
      memberId: generateSecureId('member', 22),
    }
    applyAccountNamespace(session)
    session.memberId = await ensureMemberForSession(session)
    await storage.admin?.ensureQuota?.({
      uid: session.memberId,
      username: session.username,
      email: session.linkedGmail,
    })
    await saveSession(session)
    return session
  }

  async function handleLocalLogin({ identifier, password }) {
    const raw = String(identifier || '').trim().toLowerCase()
    const accounts = await readLocalAccounts()
    const found = accounts.find(
      (a) => a.username === raw || (a.linkedGmail && a.linkedGmail.toLowerCase() === raw),
    )
    if (!found) {
      throw new Error('Không tìm thấy tài khoản với tên đăng nhập hoặc Gmail này.')
    }
    let ok = false
    if (found.passwordAlgo === 'pbkdf2-v2' && found.passwordSalt) {
      ok = await verifyPasswordPbkdf2(password, {
        hash: found.passwordHash,
        salt: found.passwordSalt,
      })
    } else {
      const checkHash = await hashPasswordWithSalt(password, found.salt)
      ok = checkHash === found.passwordHash
    }
    if (!ok) {
      throw new Error('Mật khẩu chưa chính xác.')
    }
    const session = {
      uid: '',
      username: found.username,
      displayName: found.displayName,
      email: found.linkedGmail,
      linkedGmail: found.linkedGmail,
      gmailVerified: Boolean(found.gmailVerified && isGmailAddress(found.linkedGmail)),
      authProvider: 'local',
      isCloud: false,
      memberId: found.memberId || `member-${found.username}`,
    }
    applyAccountNamespace(session)
    session.memberId = await ensureMemberForSession(session)
    await saveSession(session)
    return session
  }

  async function handleFormSubmit(form) {
    const formType = form.dataset.authForm
    const data = new FormData(form)

    if (formType === 'register') {
      const displayName = String(data.get('displayName') || '').trim()
      const username = String(data.get('username') || '').trim()
      const password = String(data.get('password') || '')
      const gmail = String(data.get('gmail') || '').trim()
      const termsAccepted = data.get('acceptTerms') === '1'
      const errMsg = validateAccountInput({ mode: 'register', username, displayName, password, gmail, termsAccepted })
      if (errMsg) {
        renderGate({ status: errMsg, isError: true })
        return
      }
      const guard = await enforceActionGuard('register', { actorKey: username || gmail })
      if (!guard.allowed) {
        renderGate({ status: guard.message, isError: true })
        return
      }
      const termsAcceptedAt = new Date().toISOString()
      renderGate({ status: 'Đang tạo tài khoản riêng…' })
      try {
        const res = await storage.auth.registerWithPassword({ username, password, email: gmail, displayName })
        const session = await syncFirebaseProfile(res.user, {
          username: res.username,
          linkedGmail: res.linkedGmail,
          displayName,
          termsAcceptedAt,
          termsVersion: CURRENT_TERMS_VERSION,
        })
        if (!isGmailSecuritySatisfied(session)) {
          renderGate({ session, status: 'Tạo tài khoản thành công! Vui lòng liên kết Gmail để bảo mật.' })
        } else {
          finishGate(session)
        }
      } catch (cloudErr) {
        const code = cloudErr?.code || ''
        if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
          try {
            const localSession = await handleLocalRegister({
              displayName,
              username,
              password,
              gmail,
              termsAcceptedAt,
              termsVersion: CURRENT_TERMS_VERSION,
            })
            if (!isGmailSecuritySatisfied(localSession)) {
              renderGate({
                session: localSession,
                status: 'Đã tạo tài khoản cục bộ trên trình duyệt này (không tự đồng bộ sang thiết bị khác). Hãy đăng nhập bằng Google / Gmail để dùng trên nhiều thiết bị.',
              })
            } else {
              finishGate(localSession)
            }
          } catch (localErr) {
            renderGate({ status: localErr.message, isError: true })
          }
          return
        }
        renderGate({
          status:
            code === 'auth/email-already-in-use'
              ? 'Email này đã được đăng ký hoặc thuộc tài khoản Google. Vui lòng chọn "Đăng nhập với Google".'
              : cloudErr?.message || 'Không thể tạo tài khoản lúc này.',
          isError: true,
        })
      }
      return
    }

    const identifier = String(data.get('identifier') || '').trim()
    const password = String(data.get('password') || '')
    const errMsg = validateAccountInput({ mode: 'login', username: identifier, password })
    if (errMsg) {
      renderGate({ status: errMsg, isError: true })
      return
    }
    const loginGuard = await enforceActionGuard('login', {
      actorKey: identifier,
      requireHuman: false,
    })
    if (!loginGuard.allowed) {
      renderGate({ status: loginGuard.message, isError: true })
      return
    }
    renderGate({ status: 'Đang kiểm tra đăng nhập…' })
    try {
      const user = await storage.auth.signInWithPassword({ identifier, password })
      clearFailedAttempts(`login:${identifier.toLowerCase()}`)
      const session = await syncFirebaseProfile(user)
      if (!(await checkAccountNotLocked(session.uid))) return
      if (!isGmailSecuritySatisfied(session)) {
        renderGate({ session, status: 'Hãy liên kết Gmail để bảo mật tài khoản và mở khóa chia sẻ.' })
      } else {
        finishGate(session)
      }
    } catch (cloudErr) {
      const code = cloudErr?.code || ''
      if (
        code === 'auth/operation-not-allowed' ||
        code === 'auth/configuration-not-found' ||
        code === 'auth/invalid-credential' ||
        code === 'auth/user-not-found'
      ) {
        try {
          const localSession = await handleLocalLogin({ identifier, password })
          clearFailedAttempts(`login:${identifier.toLowerCase()}`)
          if (!(await checkAccountNotLocked(localSession.memberId))) return
          if (!isGmailSecuritySatisfied(localSession)) {
            renderGate({
              session: localSession,
              status: 'Đang dùng tài khoản cục bộ trên trình duyệt này (không đồng bộ sang thiết bị khác). Hãy liên kết Google / Gmail để đồng bộ.',
            })
          } else {
            finishGate(localSession)
          }
        } catch (localErr) {
          const fail = recordFailedAttempt(`login:${identifier.toLowerCase()}`)
          renderGate({
            status: fail.locked
              ? `Nhập sai quá 5 lần. Đã khóa đăng nhập tạm ${formatRemainingMs(fail.remainingMs)}.`
              : `${localErr.message} (Còn ${fail.remainingAttempts} lần thử)`,
            isError: true,
          })
        }
        return
      }
      const fail = recordFailedAttempt(`login:${identifier.toLowerCase()}`)
      renderGate({
        status: fail.locked
          ? `Nhập sai quá 5 lần. Đã khóa đăng nhập tạm ${formatRemainingMs(fail.remainingMs)}.`
          : cloudErr?.message || 'Sai thông tin đăng nhập.',
        isError: true,
      })
    }
  }

  async function handleLinkGmailGoogle() {
    if (!currentSession) return
    renderGate({ session: currentSession, status: 'Đang liên kết với Google / Gmail…' })
    try {
      const linkMeta = {
        username: currentSession.username,
        displayName: currentSession.displayName,
        returnHash: globalThis.location?.hash || '',
      }
      const result = currentSession.isCloud
        ? await storage.auth.linkGoogleAccount(linkMeta)
        : await storage.auth.signInWithGoogle(linkMeta)
      if (result?.redirected) {
        renderGate({ session: currentSession, status: 'Đang chuyển tới trang xác thực Google…' })
        return
      }
      const updated = await syncFirebaseProfile(result, {
        username: currentSession.username,
        displayName: currentSession.displayName,
      })
      finishGate(updated)
    } catch (err) {
      renderGate({
        session: currentSession,
        status: formatGoogleAuthError(err, 'link'),
        isError: true,
      })
    }
  }

  async function handleLinkGmailManual(gmail) {
    const clean = normalizeEmail(gmail)
    if (!isGmailAddress(clean)) {
      renderGate({
        session: currentSession,
        status: 'Vui lòng nhập đúng địa chỉ @gmail.com.',
        isError: true,
      })
      return
    }
    const accounts = await readLocalAccounts()
    const nextAccounts = accounts.map((a) =>
      a.username === currentSession?.username
        ? { ...a, linkedGmail: clean, gmailVerified: true }
        : a,
    )
    await writeLocalAccounts(nextAccounts)
    const updated = {
      ...currentSession,
      linkedGmail: clean,
      email: clean,
      gmailVerified: true,
    }
    updated.memberId = await ensureMemberForSession(updated)
    await saveSession(updated)
    finishGate(updated)
  }

  async function signOut({ notice = 'Đã đăng xuất khỏi tài khoản.', isError = false, openModal = false } = {}) {
    try {
      await storage.auth.signOut()
    } catch {
      // Ignore if offline or local-only session
    }
    storage.setCloudSession?.({ enabled: false, uid: null })
    storage.setAccountNamespace?.(null)
    currentSession = null
    if (context?.state) {
      context.state.currentUser = null
      context.state.isServerAdmin = false
    }
    writeSessionFallback(null)
    const writer = storage?.setGlobalMeta || storage?.setMeta
    if (writer) await withTimeout(writer(LOCAL_SESSION_KEY, null), 1500, null)
    if (context?.emit) context.emit('auth:changed', null)
    closeAccountModal()
    if (openModal) {
      openAuthModal('login', { status: notice, isError })
    } else {
      hideGate()
    }
  }

  let accountModalEl = null
  let pendingAvatarDataUrl = null
  let pendingAvatarFile = null

  function closeAccountModal() {
    if (!accountModalEl) return
    accountModalEl.hidden = true
    accountModalEl.innerHTML = ''
    pendingAvatarDataUrl = null
    pendingAvatarFile = null
    document.documentElement.classList.remove('has-skn-modal')
  }

  function ensureAccountModal() {
    if (accountModalEl && accountModalEl.isConnected) return accountModalEl
    accountModalEl = document.createElement('div')
    accountModalEl.className = 'skn-modal-backdrop'
    accountModalEl.id = 'skn-account-overlay'
    accountModalEl.hidden = true
    accountModalEl.setAttribute('role', 'dialog')
    accountModalEl.setAttribute('aria-modal', 'true')
    accountModalEl.setAttribute('aria-label', 'Thông tin và Cài đặt tài khoản')
    document.body.appendChild(accountModalEl)
    accountModalEl.addEventListener('click', async (e) => {
      if (e.target.closest('[data-acc-close]') || e.target === accountModalEl) {
        closeAccountModal()
        return
      }
      if (e.target.closest('[data-acc-link-gmail]')) {
        closeAccountModal()
        renderGate({ session: currentSession })
        return
      }
      if (e.target.closest('[data-acc-clear-avatar]')) {
        pendingAvatarDataUrl = ''
        pendingAvatarFile = null
        const preview = accountModalEl.querySelector('[data-acc-avatar-box]')
        if (preview) {
          preview.textContent = (currentSession?.displayName || 'B').trim().charAt(0).toUpperCase()
        }
        return
      }
      if (e.target.closest('[data-acc-delete-submit]')) {
        const confirmChk = accountModalEl.querySelector('[data-acc-delete-confirm]')
        const statusEl = accountModalEl.querySelector('[data-acc-status]')
        if (!confirmChk?.checked) {
          if (statusEl) {
            statusEl.textContent = 'Vui lòng tích xác nhận trước khi vô hiệu hóa tài khoản.'
            statusEl.style.color = '#fca5a5'
          }
          return
        }
        const uid = currentSession?.uid || currentSession?.memberId || currentSession?.username
        if (!uid) return
        try {
          const delResult = await storage.admin?.requestAccountDeletion?.(uid)
          if (delResult?.requiresAdmin) {
            if (statusEl) {
              statusEl.textContent =
                delResult.message ||
                'Để xóa vĩnh viễn tài khoản và dữ liệu trên Cloud, vui lòng liên hệ quản trị viên để được hỗ trợ.'
              statusEl.style.color = '#fde68a'
            }
            return
          }
          await signOut({
            notice: 'Tài khoản đã chuyển vào trạng thái Chờ xóa (30 ngày) và tạm khóa đăng nhập. Nếu muốn khôi phục trong 30 ngày, vui lòng liên hệ quản trị viên.',
            isError: true,
          })
        } catch (err) {
          if (statusEl) {
            statusEl.textContent = err?.message || 'Không thể gửi yêu cầu xóa tài khoản lúc này.'
            statusEl.style.color = '#fca5a5'
          }
        }
      }
    })
    accountModalEl.addEventListener('change', async (e) => {
      if (!e.target.matches('[data-acc-avatar-input]')) return
      const file = e.target.files?.[0]
      if (!file) return
      const statusEl = accountModalEl.querySelector('[data-acc-status]')
      try {
        const compressed = await storage.compressImage(file, 320, 0.85)
        pendingAvatarDataUrl = compressed.src
        pendingAvatarFile = file
        const preview = accountModalEl.querySelector('[data-acc-avatar-box]')
        if (preview) {
          preview.innerHTML = `<img src="${escapeHtml(sanitizeUrl(compressed.src))}" alt="Xem trước ảnh đại diện" />`
        }
        if (statusEl) {
          statusEl.textContent = 'Đã nén & xóa EXIF/GPS ảnh đại diện. Bấm "Lưu thay đổi" để áp dụng.'
          statusEl.style.color = '#86efac'
        }
      } catch (err) {
        if (statusEl) {
          statusEl.textContent = err?.message || 'Không thể xử lý ảnh đại diện.'
          statusEl.style.color = '#fca5a5'
        }
      }
    })
    accountModalEl.addEventListener('submit', async (e) => {
      if (e.target.matches('[data-acc-profile-form]')) {
        e.preventDefault()
        const statusEl = accountModalEl.querySelector('[data-acc-status]')
        const fd = new FormData(e.target)
        const nextName = String(fd.get('displayName') || '').trim().slice(0, 60)
        const nextPrivacy = ['private', 'linked', 'selected'].includes(fd.get('defaultPrivacy'))
          ? fd.get('defaultPrivacy')
          : 'linked'
        if (!nextName) {
          if (statusEl) statusEl.textContent = 'Vui lòng nhập tên hiển thị.'
          return
        }
        let nextAvatarUrl = currentSession?.avatarUrl || ''
        if (pendingAvatarDataUrl === '') {
          nextAvatarUrl = ''
        } else if (pendingAvatarDataUrl) {
          if (currentSession?.isCloud && pendingAvatarFile && storage?.uploadMedia) {
            try {
              const res = await storage.uploadMedia(pendingAvatarFile, {
                folder: 'avatars',
                visibility: 'public',
                maxWidth: 320,
                quality: 0.85,
              })
              nextAvatarUrl = res?.url || res?.src || ''
            } catch {
              nextAvatarUrl = ''
              if (statusEl) {
                statusEl.textContent = 'Chưa tải được ảnh đại diện lên R2. Vui lòng thử lại sau.'
                statusEl.style.color = '#fde68a'
              }
            }
          } else {
            nextAvatarUrl = pendingAvatarDataUrl
          }
        }
        try {
          if (currentSession?.isCloud && storage?.auth?.saveUserProfile) {
            await storage.auth.saveUserProfile({
              displayName: nextName,
              username: currentSession.username,
              code: nextName.charAt(0).toUpperCase(),
              linkedGmail: currentSession.linkedGmail || '',
              gmailVerified: Boolean(currentSession.gmailVerified),
              authProvider: currentSession.authProvider || 'google',
              avatarUrl: nextAvatarUrl.startsWith('data:') ? '' : nextAvatarUrl,
              defaultPrivacy: nextPrivacy,
            })
          }
          const updated = {
            ...currentSession,
            displayName: nextName,
            avatarUrl: nextAvatarUrl,
            defaultPrivacy: nextPrivacy,
          }
          await saveSession(updated)
          const members = (await storage?.getMembers?.()) || []
          if (updated.memberId && members.some((m) => m.id === updated.memberId)) {
            await storage.saveMembers(
              members.map((m) =>
                m.id === updated.memberId
                  ? { ...m, name: nextName, code: nextName.charAt(0).toUpperCase() }
                  : m,
              ),
            )
          }
          pendingAvatarDataUrl = null
          pendingAvatarFile = null
          if (statusEl) {
            statusEl.textContent = 'Đã lưu thông tin tài khoản thành công.'
            statusEl.style.color = '#86efac'
          }
          if (context?.emit) context.emit('auth:changed', updated)
        } catch (err) {
          if (statusEl) {
            statusEl.textContent = err?.message || 'Không thể lưu thông tin tài khoản.'
            statusEl.style.color = '#fca5a5'
          }
        }
        return
      }
      if (e.target.matches('[data-acc-pw-form]')) {
        e.preventDefault()
        const statusEl = accountModalEl.querySelector('[data-acc-status]')
        const fd = new FormData(e.target)
        const curPw = String(fd.get('currentPassword') || '')
        const newPw = String(fd.get('newPassword') || '')
        const confirmPw = String(fd.get('confirmPassword') || '')
        if (newPw.length < 6) {
          if (statusEl) {
            statusEl.textContent = 'Mật khẩu mới cần ít nhất 6 ký tự.'
            statusEl.style.color = '#fca5a5'
          }
          return
        }
        if (newPw !== confirmPw) {
          if (statusEl) {
            statusEl.textContent = 'Mật khẩu xác nhận chưa trùng khớp.'
            statusEl.style.color = '#fca5a5'
          }
          return
        }
        try {
          if (currentSession?.isCloud) {
            await storage.auth.changePassword(curPw, newPw)
          } else {
            const accounts = await readLocalAccounts()
            const idx = accounts.findIndex((a) => a.username === currentSession?.username)
            if (idx < 0) throw new Error('Không tìm thấy tài khoản cục bộ.')
            const acc = accounts[idx]
            let ok = false
            if (acc.passwordAlgo === 'pbkdf2-v2' && acc.passwordSalt) {
              ok = await verifyPasswordPbkdf2(curPw, { hash: acc.passwordHash, salt: acc.passwordSalt })
            } else {
              ok = (await hashPasswordWithSalt(curPw, acc.salt)) === acc.passwordHash
            }
            if (!ok) throw new Error('Mật khẩu hiện tại chưa chính xác.')
            const salt = randomHex(12)
            accounts[idx] = {
              ...acc,
              salt,
              passwordHash: await hashPasswordWithSalt(newPw, salt),
              passwordAlgo: '',
            }
            await writeLocalAccounts(accounts)
          }
          e.target.reset()
          if (statusEl) {
            statusEl.textContent = 'Đã đổi mật khẩu thành công!'
            statusEl.style.color = '#86efac'
          }
        } catch (err) {
          if (statusEl) {
            statusEl.textContent = err?.message || 'Không thể đổi mật khẩu. Hãy kiểm tra lại mật khẩu hiện tại.'
            statusEl.style.color = '#fca5a5'
          }
        }
      }
    })
    return accountModalEl
  }

  function openAccountModal() {
    if (!currentSession) {
      renderGate()
      return
    }
    pendingAvatarDataUrl = null
    pendingAvatarFile = null
    const el = ensureAccountModal()
    const isGoogleOnly = currentSession.authProvider === 'google'
    const initial = (currentSession.displayName || currentSession.username || 'B').trim().charAt(0).toUpperCase()
    const defPrivacy = ['private', 'linked', 'selected'].includes(currentSession.defaultPrivacy)
      ? currentSession.defaultPrivacy
      : 'linked'
    el.innerHTML = `<div class="skn-modal-card skn-account-modal">
      <div class="skn-modal-head">
        <div>
          <p class="skn-modal-eyebrow">Quản lý tài khoản</p>
          <h2>Thông tin &amp; Cài đặt</h2>
        </div>
        <button type="button" class="skn-modal-close" data-acc-close aria-label="Đóng">Đóng ×</button>
      </div>
      <div class="skn-modal-body">
        <div class="acc-avatar-row">
          <div class="acc-avatar-preview" data-acc-avatar-box>${
            currentSession.avatarUrl && sanitizeUrl(currentSession.avatarUrl)
              ? `<img src="${escapeHtml(sanitizeUrl(currentSession.avatarUrl))}" alt="Ảnh đại diện" />`
              : escapeHtml(initial)
          }</div>
          <div class="acc-avatar-meta">
            <div class="acc-avatar-actions">
              <label class="skn-btn skn-btn-sm" style="cursor:pointer">
                Đổi ảnh đại diện
                <input type="file" accept="image/*" data-acc-avatar-input hidden />
              </label>
              <button type="button" class="skn-btn skn-btn-sm skn-btn-ghost" data-acc-clear-avatar>Gỡ ảnh</button>
            </div>
            <small>Ảnh được nén gọn &amp; tự động xóa vị trí EXIF/GPS ngay trên trình duyệt trước khi lưu.</small>
          </div>
        </div>

        <form class="acc-section" data-acc-profile-form>
          <h3>Hồ sơ &amp; Quyền riêng tư mặc định</h3>
          <label class="acc-field">
            <span>Tên hiển thị</span>
            <input type="text" name="displayName" required maxlength="60" value="${escapeHtml(currentSession.displayName || '')}" />
          </label>
          <label class="acc-field">
            <span>Quyền xem mặc định khi tạo album mới</span>
            <select name="defaultPrivacy">
              <option value="linked" ${defPrivacy === 'linked' ? 'selected' : ''}>Chia sẻ trong ngăn tương ứng</option>
              <option value="private" ${defPrivacy === 'private' ? 'selected' : ''}>Chỉ mình tôi xem (Riêng tư)</option>
              <option value="selected" ${defPrivacy === 'selected' ? 'selected' : ''}>Chọn từng người xem</option>
            </select>
          </label>
          <div>
            <button type="submit" class="skn-btn skn-btn-primary">Lưu thay đổi hồ sơ</button>
          </div>
        </form>

        <div class="acc-section">
          <h3>Gmail liên kết &amp; Mật khẩu</h3>
          <div class="acc-info-row">
            <div>
              <strong>${escapeHtml(currentSession.linkedGmail || 'Chưa liên kết Gmail')}</strong><br/>
              <small style="opacity:0.7">${currentSession.gmailVerified ? 'Đã xác minh bảo mật' : 'Chưa xác minh'}</small>
            </div>
            ${currentSession.gmailVerified ? '' : '<button type="button" class="skn-btn skn-btn-sm" data-acc-link-gmail>Liên kết Gmail</button>'}
          </div>
          ${
            isGoogleOnly
              ? `<p class="skn-legal-note" style="margin-top:0">Bạn đang đăng nhập bằng tài khoản <strong>Google</strong> nên không có mật khẩu riêng tại Lưu Kỷ Niệm. Để đổi mật khẩu, hãy quản lý trực tiếp trong Tài khoản Google của bạn.</p>`
              : `<form class="acc-section" style="padding:4px 0 0;border:0" data-acc-pw-form>
                  <label class="acc-field">
                    <span>Mật khẩu hiện tại</span>
                    <input type="password" name="currentPassword" required autocomplete="current-password" />
                  </label>
                  <label class="acc-field">
                    <span>Mật khẩu mới (tối thiểu 6 ký tự)</span>
                    <input type="password" name="newPassword" required minlength="6" autocomplete="new-password" />
                  </label>
                  <label class="acc-field">
                    <span>Nhập lại mật khẩu mới</span>
                    <input type="password" name="confirmPassword" required minlength="6" autocomplete="new-password" />
                  </label>
                  <div>
                    <button type="submit" class="skn-btn">Đổi mật khẩu</button>
                  </div>
                </form>`
          }
        </div>

        <div class="acc-danger-box">
          <h3>Vùng nguy hiểm · Xóa / Vô hiệu hóa tài khoản</h3>
          <p>Tài khoản sẽ chuyển ngay sang trạng thái <strong>Chờ xóa (30 ngày)</strong>, tự động đăng xuất và tạm khóa đăng nhập. Quản trị viên có thể khôi phục trong 30 ngày trước khi dọn dẹp vĩnh viễn.</p>
          <label class="auth-terms-row">
            <input type="checkbox" data-acc-delete-confirm />
            <span>Tôi hiểu và xác nhận muốn vô hiệu hóa tài khoản này (chờ xóa 30 ngày).</span>
          </label>
          <div>
            <button type="button" class="skn-btn acc-danger-btn" data-acc-delete-submit>Vô hiệu hóa tài khoản</button>
          </div>
        </div>

        <p class="skn-share-status" role="status" data-acc-status></p>
      </div>
    </div>`
    el.hidden = false
    document.documentElement.classList.add('has-skn-modal')
  }

  async function findUserByIdentifier(identifier) {
    const clean = String(identifier || '').trim().toLowerCase()
    if (!clean) return null
    if (currentSession?.isCloud && storage?.auth?.findAccountByIdentifier) {
      try {
        const hit = await storage.auth.findAccountByIdentifier(clean)
        if (hit) return hit
      } catch {
        // Fallback to local search
      }
    }
    const members = (await storage?.getMembers?.()) || []
    const localHit = members.find(
      (m) =>
        (m.gmail && m.gmail.toLowerCase() === clean) ||
        (m.username && m.username.toLowerCase() === clean) ||
        m.name.toLowerCase() === clean,
    )
    return localHit
      ? {
          id: localHit.id,
          uid: localHit.uid || '',
          displayName: localHit.name,
          code: localHit.code,
          gmail: localHit.gmail || '',
          username: localHit.username || '',
        }
      : null
  }

  function clearResetParamsFromUrl() {
    try {
      const url = new URL(window.location.href)
      let changed = false
      for (const key of ['mode', 'oobCode', 'apiKey', 'lang', 'continueUrl']) {
        if (url.searchParams.has(key)) {
          url.searchParams.delete(key)
          changed = true
        }
      }
      if (changed) {
        const nextUrl = `${url.pathname}${url.search}${url.hash}`
        window.history.replaceState(window.history.state, '', nextUrl || '/')
      }
    } catch {
      // ignore URL rewrite errors
    }
  }

  async function checkResetPasswordActionUrl() {
    if (resetUrlHandled || typeof window === 'undefined') return
    let modeParam = ''
    let oobCode = ''
    try {
      const params = new URLSearchParams(window.location.search || '')
      modeParam = params.get('mode') || ''
      oobCode = (params.get('oobCode') || '').trim()
    } catch {
      return
    }
    if (modeParam !== 'resetPassword' || !oobCode) return
    resetUrlHandled = true
    resetState = {
      sent: false,
      googleOnly: false,
      phase: 'verifying',
      oobCode,
      email: '',
      resendAvailableAt: 0,
      resendWaitSec: 0,
    }
    openAuthModal('resetConfirm', { status: 'Đang kiểm tra liên kết…' })
    try {
      const email = await storage.auth.verifyPasswordResetCode(oobCode)
      resetState = { ...resetState, phase: 'ready', email: String(email || '') }
      renderGate({ status: '' })
    } catch {
      clearResetParamsFromUrl()
      resetState = { ...resetState, phase: 'invalid', oobCode: '' }
      renderGate({
        status: 'Liên kết đã hết hạn hoặc đã được sử dụng. Vui lòng yêu cầu liên kết mới.',
        isError: true,
      })
    }
  }

  async function handleConfirmNewPassword(form) {
    const fd = new FormData(form)
    const newPassword = String(fd.get('newPassword') || '')
    const confirmPassword = String(fd.get('confirmPassword') || '')
    if (newPassword.length < 6) {
      renderGate({ status: 'Mật khẩu mới cần ít nhất 6 ký tự.', isError: true })
      return
    }
    if (newPassword !== confirmPassword) {
      renderGate({ status: 'Hai ô mật khẩu mới chưa khớp nhau.', isError: true })
      return
    }
    renderGate({ status: 'Đang lưu mật khẩu mới…' })
    try {
      await storage.auth.confirmPasswordReset(resetState.oobCode, newPassword)
      clearResetParamsFromUrl()
      resetState = { ...resetState, phase: 'done', oobCode: '' }
      renderGate({ status: 'Đã cập nhật mật khẩu mới thành công.' })
    } catch (err) {
      const code = String(err?.code || '')
      if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
        clearResetParamsFromUrl()
        resetState = { ...resetState, phase: 'invalid', oobCode: '' }
        renderGate({
          status: 'Liên kết đã hết hạn hoặc đã được sử dụng. Vui lòng gửi lại liên kết mới.',
          isError: true,
        })
        return
      }
      if (code === 'auth/weak-password') {
        renderGate({ status: 'Mật khẩu mới quá yếu. Hãy chọn mật khẩu tối thiểu 6 ký tự khó đoán hơn.', isError: true })
        return
      }
      renderGate({ status: err?.message || 'Không thể lưu mật khẩu mới lúc này.', isError: true })
    }
  }

  async function handleForgotSendResetEmail(emailInput) {
    const email = normalizeEmail(emailInput)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      renderGate({ status: 'Vui lòng nhập đúng địa chỉ email đã đăng ký.', isError: true })
      return
    }
    const guard = await enforceActionGuard('otpSend', { actorKey: email })
    if (!guard.allowed) {
      renderGate({ status: guard.message, isError: true })
      return
    }
    if (typeof storage?.auth?.sendPasswordResetEmail !== 'function') {
      renderGate({
        status: 'Hệ thống email đặt lại mật khẩu tạm thời chưa sẵn sàng. Vui lòng thử lại sau.',
        isError: true,
      })
      return
    }
    renderGate({ status: 'Đang kiểm tra phương thức đăng nhập & gửi liên kết…' })
    try {
      await storage.auth.sendPasswordResetEmail(email)
      resetState = {
        sent: true,
        googleOnly: false,
        phase: 'verifying',
        oobCode: '',
        email,
        resendAvailableAt: Date.now() + 30000,
        resendWaitSec: 30,
      }
      renderGate({
        status: 'Đã gửi yêu cầu. Vui lòng kiểm tra hộp thư email (cả mục Rác/Quảng cáo).',
      })
      startOtpTimer()
    } catch (err) {
      const code = String(err?.code || '')
      if (code === 'auth/google-only-account') {
        resetState = {
          sent: false,
          googleOnly: true,
          phase: 'verifying',
          oobCode: '',
          email,
          resendAvailableAt: 0,
          resendWaitSec: 0,
        }
        renderGate({
          status: 'Tài khoản này chưa có mật khẩu (đang đăng nhập bằng Google). Vui lòng bấm nút Tiếp tục với Google.',
        })
        return
      }
      if (code === 'auth/user-not-found') {
        resetState = {
          sent: true,
          googleOnly: false,
          phase: 'verifying',
          oobCode: '',
          email,
          resendAvailableAt: Date.now() + 30000,
          resendWaitSec: 30,
        }
        renderGate({
          status: 'Nếu email đã đăng ký bằng mật khẩu, liên kết đặt lại sẽ sớm gửi tới hộp thư của bạn.',
        })
        startOtpTimer()
        return
      }
      let msg = err?.message || 'Không thể gửi email đặt lại mật khẩu lúc này.'
      if (code === 'auth/invalid-email') msg = 'Địa chỉ email không hợp lệ.'
      else if (code === 'auth/too-many-requests') msg = 'Bạn đã gửi yêu cầu quá nhiều lần. Vui lòng thử lại sau ít phút.'
      else if (code === 'auth/network-request-failed') msg = 'Không có kết nối mạng. Vui lòng kiểm tra Internet và thử lại.'
      renderGate({ status: msg, isError: true })
    }
  }

  function bindEvents() {
    const el = ensureGateElement()
    if (eventsBound) return
    eventsBound = true
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-auth-close]') || e.target === el) {
        if (!currentSession || isGmailSecuritySatisfied(currentSession)) {
          hideGate()
        }
        return
      }
      const tab = e.target.closest('[data-auth-tab]')
      if (tab) {
        stopOtpTimer()
        currentMode = tab.dataset.authTab === 'register' ? 'register' : 'login'
        showAuthForm = false
        renderGate()
        return
      }
      const showFormBtn = e.target.closest('[data-auth-show-form]')
      if (showFormBtn) {
        currentMode = showFormBtn.dataset.authShowForm === 'register' ? 'register' : 'login'
        showAuthForm = true
        renderGate()
        return
      }
      if (e.target.closest('[data-auth-back-options]')) {
        showAuthForm = false
        renderGate()
        return
      }
      if (e.target.closest('[data-auth-forgot-open]')) {
        stopOtpTimer()
        currentMode = 'forgot'
        showAuthForm = false
        resetState = {
          sent: false,
          googleOnly: false,
          phase: 'verifying',
          oobCode: '',
          email: '',
          resendAvailableAt: 0,
          resendWaitSec: 0,
        }
        renderGate()
        return
      }
      if (e.target.closest('[data-auth-back-login]')) {
        stopOtpTimer()
        currentMode = 'login'
        showAuthForm = false
        renderGate()
        return
      }
      if (e.target.closest('[data-auth-resend-reset]')) {
        if (resetState.email) handleForgotSendResetEmail(resetState.email)
        return
      }
      if (e.target.closest('[data-auth-google]')) {
        handleGoogleLogin()
        return
      }
      if (e.target.closest('[data-auth-link-google]')) {
        handleLinkGmailGoogle()
        return
      }
      if (e.target.closest('[data-auth-continue-limited]')) {
        finishGate(currentSession)
        return
      }
      if (e.target.closest('[data-auth-logout]')) {
        signOut()
      }
    })
    el.addEventListener('submit', (e) => {
      if (e.target.matches('[data-auth-form]')) {
        e.preventDefault()
        handleFormSubmit(e.target)
        return
      }
      if (e.target.matches('[data-auth-forgot-email]')) {
        e.preventDefault()
        handleForgotSendResetEmail(new FormData(e.target).get('gmail'))
        return
      }
      if (e.target.matches('[data-auth-reset-confirm]')) {
        e.preventDefault()
        handleConfirmNewPassword(e.target)
        return
      }
      if (e.target.matches('[data-auth-link-form]')) {
        e.preventDefault()
        const gmail = new FormData(e.target).get('gmail')
        handleLinkGmailManual(gmail)
      }
    })
    el.addEventListener('change', (e) => {
      if (e.target.matches('[data-auth-terms-check]')) {
        const btn = el.querySelector('[data-auth-register-submit]')
        if (btn) btn.disabled = !e.target.checked
      }
    })
    if (!globalEventsBound && typeof document !== 'undefined') {
      globalEventsBound = true
      document.addEventListener('click', (e) => {
        const trigger = e.target.closest('[data-open-auth]')
        if (trigger) {
          e.preventDefault()
          openAuthModal(trigger.dataset.openAuth === 'register' ? 'register' : 'login')
        }
      })
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && authGateEl && !authGateEl.hidden) {
          if (!currentSession || isGmailSecuritySatisfied(currentSession)) hideGate()
        }
      })
    }
  }

  async function getInitialSession() {
    bindEvents()
    let redirectRes = null
    if (typeof storage.auth?.consumeGoogleRedirectResult === 'function') {
      redirectRes = await withTimeout(storage.auth.consumeGoogleRedirectResult(), 4500, null)
      if (
        redirectRes?.pending?.returnHash &&
        redirectRes.pending.returnHash.startsWith('#') &&
        globalThis.location?.hash !== redirectRes.pending.returnHash
      ) {
        globalThis.history?.replaceState?.({}, '', redirectRes.pending.returnHash)
      }
      if (redirectRes?.user) {
        try {
          const { openedAdmin, session } = await finalizeGoogleUser(redirectRes.user, {
            action: redirectRes.pending?.action || 'login',
            termsAcceptedAt: redirectRes.pending?.termsAcceptedAt || new Date().toISOString(),
            termsVersion: redirectRes.pending?.termsVersion || CURRENT_TERMS_VERSION,
            username: redirectRes.pending?.username || '',
            displayName: redirectRes.pending?.displayName || '',
          })
          if (openedAdmin) return null
          currentSession = session
          if (context?.state) context.state.currentUser = session
          hideGate()
          return session
        } catch (err) {
          renderGate({
            status: formatGoogleAuthError(err, redirectRes.pending?.action || 'login'),
            isError: true,
          })
        }
      }
    }

    let saved = null
    try {
      saved = await loadSavedSession()
    } catch {
      saved = null
    }
    if (saved) {
      delete saved.isAdmin
      if (saved.isCloud && saved.uid) {
        let verifiedUser = '__timeout__'
        if (typeof storage.auth?.getCurrentAuthUser === 'function') {
          verifiedUser = await withTimeout(storage.auth.getCurrentAuthUser(), 5000, '__timeout__')
        }
        if (verifiedUser && verifiedUser !== '__timeout__' && verifiedUser.uid !== saved.uid) {
          storage.setCloudSession?.({ enabled: false, uid: null })
          currentSession = null
          if (context?.state) {
            context.state.currentUser = null
            context.state.isServerAdmin = false
          }
          await saveSession(null).catch(() => {})
          hideGate()
          return null
        }
        if (verifiedUser === null) {
          saved.authExpired = true
          storage.setCloudSession?.({ enabled: false, uid: null })
          if (context?.state) context.state.isServerAdmin = false
        } else {
          saved.authExpired = false
          storage.setCloudSession?.({ enabled: true, uid: saved.uid })
        }
      }
      currentSession = saved
      if (context?.state) context.state.currentUser = saved
      applyAccountNamespace(saved)
      saved.memberId = await ensureMemberForSession(saved)
      if (redirectRes?.error) {
        renderGate({
          session: saved,
          status: formatGoogleAuthError(redirectRes.error, redirectRes.pending?.action || 'link'),
          isError: true,
        })
      } else {
        hideGate()
      }
      return saved
    }
    if (redirectRes?.error) {
      openAuthModal('login')
      renderGate({
        status: formatGoogleAuthError(redirectRes.error, redirectRes.pending?.action || 'login'),
        isError: true,
      })
      return null
    }
    hideGate()
    return null
  }

  async function requireAuth() {
    const existing = await getInitialSession()
    if (existing) return existing
    openAuthModal('login')
    return new Promise((resolve) => {
      resolveGatePromise = resolve
    })
  }

  if (typeof document !== 'undefined') {
    bindEvents()
    checkResetPasswordActionUrl()
  }

  return {
    getInitialSession,
    requireAuth,
    getSession: () => currentSession,
    isGmailVerified: () => isGmailSecuritySatisfied(currentSession),
    openLoginModal: () => openAuthModal('login'),
    openRegisterModal: () => openAuthModal('register'),
    openAuthModal,
    openLinkGmailModal: () => renderGate({ session: currentSession }),
    openAccountModal,
    signOut,
    findUserByIdentifier,
  }
}
