// Feature Legal, Cookie Banner, Share/QR Modal & Payment Guide Modal for LuuKyNiem.com
// Tuân thủ Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân và CSP nghiêm ngặt (không dùng API ngoài).

import { escapeHtml, sanitizeUrl } from '../../core/dom.js'
import { downloadQrPng, drawQrToCanvas } from '../../core/qr.js'

const COOKIE_CONSENT_KEY = 'skn_cookie_consent_v1'
export const CURRENT_TERMS_VERSION = '2026-12-v1'
export const PUBLIC_BASE_URL = 'https://luukyniem.com'

export const DEFAULT_SITE_CONFIG = Object.freeze({
  brandName: 'Sổ Kỷ Niệm (LuuKyNiem.com)',
  ownerName: 'Chủ sở hữu Sổ Kỷ Niệm (cập nhật trong trang Admin)',
  taxCode: 'Đang cập nhật',
  supportEmail: '',
  supportPhone: 'Đang cập nhật (Zalo / SĐT)',
  address: 'Đang cập nhật',
  defaultPlanName: 'Gói Mở Khóa Trang Kỷ Niệm',
  defaultPriceVnd: 0,
  bankName: 'Đang cập nhật',
  bankAccountNumber: 'Đang cập nhật',
  bankAccountHolder: 'Đang cập nhật',
  bankTransferPrefix: 'SKN',
  bankQrUrl: '',
  bankQrPayload: '',
})

const LEGAL_TABS = [
  { id: 'terms', label: 'Điều khoản' },
  { id: 'privacy', label: 'Bảo mật (NĐ 13)' },
  { id: 'copyright', label: 'Bản quyền & Nội dung' },
  { id: 'contact', label: 'Liên hệ & Pháp lý' },
]

export function formatVnd(amount) {
  const num = Number(amount || 0)
  if (!Number.isFinite(num) || num <= 0) return 'Liên hệ báo giá'
  return `${Math.round(num).toLocaleString('vi-VN')} đ`
}

export function buildPublicAlbumUrl(albumId) {
  const cleanId = encodeURIComponent(String(albumId || '').trim())
  return `${PUBLIC_BASE_URL}/?id=${cleanId}`
}

export function renderLegalLinksRow(className = 'skn-legal-links') {
  return `<div class="${escapeHtml(className)}" role="navigation" aria-label="Thông tin pháp lý">
    <button type="button" data-open-legal="terms">Điều khoản sử dụng</button>
    <span aria-hidden="true">·</span>
    <button type="button" data-open-legal="privacy">Chính sách bảo mật</button>
    <span aria-hidden="true">·</span>
    <button type="button" data-open-legal="copyright">Bản quyền</button>
    <span aria-hidden="true">·</span>
    <button type="button" data-open-legal="contact">Liên hệ &amp; Pháp lý</button>
  </div>`
}

function renderLegalTabContent(tabId, cfg) {
  const emailDisplay = cfg.supportEmail
    ? `<a href="mailto:${escapeHtml(cfg.supportEmail)}">${escapeHtml(cfg.supportEmail)}</a>`
    : 'Chưa cập nhật (quản trị viên sẽ bổ sung trong trang quản trị)'

  if (tabId === 'privacy') {
    return `<div class="skn-legal-doc">
      <h3>Chính sách bảo mật &amp; Bảo vệ dữ liệu cá nhân</h3>
      <p class="skn-legal-meta">Áp dụng theo Nghị định 13/2023/NĐ-CP · Phiên bản ${escapeHtml(CURRENT_TERMS_VERSION)}</p>
      <h4>1. Cam kết không bán hoặc chia sẻ dữ liệu trái phép</h4>
      <p>LuuKyNiem.com chỉ sử dụng dữ liệu cá nhân (tên hiển thị, Gmail liên kết, nhật ký đồng ý điều khoản và nội dung kỷ niệm bạn tải lên) để vận hành dịch vụ cho chính bạn. Chúng tôi cam kết <strong>không mua bán, trao đổi hoặc cho thuê</strong> dữ liệu cá nhân cho bất kỳ bên thứ ba nào vì mục đích quảng cáo.</p>
      <h4>2. Tự động xóa dữ liệu định vị EXIF/GPS &amp; Mã hóa riêng tư</h4>
      <p>Mọi hình ảnh tải lên đều được nén và <strong>xóa siêu dữ liệu EXIF/GPS nhạy cảm ngay trên trình duyệt</strong> trước khi đẩy lên kho lưu trữ Cloudflare R2. Đối với các ngăn/album riêng tư, nội dung được mã hóa AES-GCM chuẩn Zero-Knowledge.</p>
      <h4>3. Cookie &amp; Bộ nhớ cục bộ (LocalStorage / IndexedDB)</h4>
      <p>Trang web sử dụng Cookie/LocalStorage thiết yếu để duy trì phiên đăng nhập Firebase, lưu lựa chọn giao diện cá nhân và nhớ trạng thái đồng ý thông báo Cookie. Chúng tôi không cài đặt Cookie theo dõi quảng cáo.</p>
      <h4>4. Quyền của chủ thể dữ liệu</h4>
      <p>Theo Nghị định 13/2023/NĐ-CP, bạn có quyền truy cập, chỉnh sửa, xuất bản sao lưu và <strong>yêu cầu xóa tài khoản cùng toàn bộ dữ liệu trên Cloudflare R2 và Firestore</strong> bất kỳ lúc nào qua thông tin liên hệ tại mục <em>Liên hệ &amp; Pháp lý</em>.</p>
    </div>`
  }

  if (tabId === 'copyright') {
    return `<div class="skn-legal-doc">
      <h3>Quy định Bản quyền &amp; Nội dung bị nghiêm cấm</h3>
      <p class="skn-legal-meta">Tuân thủ pháp luật nước Cộng hòa Xã hội Chủ nghĩa Việt Nam</p>
      <h4>1. Trách nhiệm bản quyền nội dung</h4>
      <p>Người dùng sở hữu hoặc phải có sự đồng ý hợp pháp của chủ sở hữu/nhân vật xuất hiện trong mọi hình ảnh, video, âm thanh và văn bản tải lên LuuKyNiem.com. Bạn hoàn toàn chịu trách nhiệm trước pháp luật về tính hợp pháp và bản quyền của nội dung mình đăng tải.</p>
      <h4>2. Nghiêm cấm các hành vi và nội dung sau</h4>
      <ul>
        <li>Nội dung vi phạm pháp luật Việt Nam, chống phá Nhà nước, phản động, kích động bạo lực hoặc gây chia rẽ.</li>
        <li>Nội dung khiêu dâm, đồi trụy, trái thuần phong mỹ tục, xâm hại trẻ em hoặc quyền riêng tư cá nhân.</li>
        <li>Nội dung vu khống, bôi nhọ danh dự, nhân phẩm, giả mạo tổ chức/cá nhân hoặc phát tán mã độc, lừa đảo.</li>
        <li>Nội dung xâm phạm bản quyền, thương hiệu, quyền sở hữu trí tuệ của bên thứ ba.</li>
      </ul>
      <h4>3. Biện pháp xử lý</h4>
      <p>Khi nhận được báo cáo vi phạm có cơ sở, LuuKyNiem.com có quyền tạm khóa trang/tài khoản, ngừng chia sẻ công khai và phối hợp cung cấp thông tin cho cơ quan chức năng theo đúng quy định pháp luật.</p>
    </div>`
  }

  if (tabId === 'contact') {
    return `<div class="skn-legal-doc">
      <h3>Thông tin Chủ sở hữu &amp; Liên hệ</h3>
      <p class="skn-legal-meta">Mọi yêu cầu hỗ trợ, bản quyền hoặc xóa dữ liệu cá nhân vui lòng liên hệ trực tiếp:</p>
      <dl class="skn-contact-grid">
        <div>
          <dt>Đơn vị / Chủ sở hữu</dt>
          <dd>${escapeHtml(cfg.ownerName || DEFAULT_SITE_CONFIG.ownerName)}</dd>
        </div>
        <div>
          <dt>Mã số thuế (MST)</dt>
          <dd>${escapeHtml(cfg.taxCode || 'Đang cập nhật')}</dd>
        </div>
        <div>
          <dt>Email hỗ trợ</dt>
          <dd>${emailDisplay}</dd>
        </div>
        <div>
          <dt>Zalo / Số điện thoại</dt>
          <dd>${escapeHtml(cfg.supportPhone || 'Đang cập nhật')}</dd>
        </div>
        <div class="is-full">
          <dt>Địa chỉ liên hệ</dt>
          <dd>${escapeHtml(cfg.address || 'Đang cập nhật')}</dd>
        </div>
      </dl>
      <p class="skn-legal-note">Thời gian phản hồi yêu cầu về bảo mật &amp; xóa dữ liệu cá nhân (theo Nghị định 13/2023/NĐ-CP): trong vòng 72 giờ làm việc kể từ khi xác minh chính chủ tài khoản.</p>
    </div>`
  }

  return `<div class="skn-legal-doc">
    <h3>Điều khoản sử dụng dịch vụ</h3>
    <p class="skn-legal-meta">Website: ${escapeHtml(PUBLIC_BASE_URL)} · Phiên bản ${escapeHtml(CURRENT_TERMS_VERSION)}</p>
    <h4>1. Phạm vi dịch vụ</h4>
    <p>LuuKyNiem.com cung cấp không gian tạo và lưu giữ sổ ảnh kỷ niệm trực tuyến (bản thân, cặp đôi, gia đình, bạn bè, thú cưng) cùng tính năng chia sẻ trang công khai bằng đường dẫn và mã QR sau khi kích hoạt gói.</p>
    <h4>2. Tài khoản &amp; Bảo mật</h4>
    <p>Bạn có trách nhiệm bảo mật thông tin đăng nhập, mật khẩu phòng riêng tư và khóa khôi phục. Mỗi tài khoản mới được cấp hạn mức dùng thử an toàn và có thể mở khóa chia sẻ công khai khi hoàn tất kích hoạt gói.</p>
    <h4>3. Lưu trữ &amp; Chia sẻ công khai</h4>
    <p>Tài khoản dùng thử có thể tạo và xem trước trang kỷ niệm. Khi trang đã được mở khóa (kích hoạt), chủ sở hữu có thể chia sẻ công khai qua đường dẫn <code>${escapeHtml(PUBLIC_BASE_URL)}/?id=...</code> và mã QR. Chỉ chủ sở hữu mới có quyền chỉnh sửa hoặc xóa nội dung trang.</p>
    <h4>4. Thay đổi điều khoản</h4>
    <p>Chúng tôi có thể cập nhật điều khoản để phù hợp với quy định pháp luật và tính năng mới. Việc tiếp tục sử dụng dịch vụ sau khi thông báo đồng nghĩa bạn chấp thuận phiên bản cập nhật.</p>
  </div>`
}

export function init(context) {
  const storage = context?.storage
  let cachedConfig = { ...DEFAULT_SITE_CONFIG }
  let overlayEl = null
  let legalBarEl = null
  let cookieBannerEl = null
  let activeLegalTab = 'terms'
  let eventsBound = false

  async function refreshConfig() {
    if (!storage?.siteConfig?.getPublicConfig) {
      return cachedConfig
    }
    try {
      const loaded = await storage.siteConfig.getPublicConfig()
      if (loaded && typeof loaded === 'object') {
        cachedConfig = { ...DEFAULT_SITE_CONFIG, ...loaded }
      }
    } catch {
      // Giữ cấu hình mặc định an toàn khi offline
    }
    return cachedConfig
  }

  function ensureOverlay() {
    if (overlayEl && overlayEl.isConnected) return overlayEl
    overlayEl = document.createElement('div')
    overlayEl.className = 'skn-modal-backdrop'
    overlayEl.id = 'skn-legal-overlay'
    overlayEl.hidden = true
    overlayEl.setAttribute('role', 'dialog')
    overlayEl.setAttribute('aria-modal', 'true')
    document.body.appendChild(overlayEl)
    return overlayEl
  }

  function closeModal() {
    if (!overlayEl) return
    overlayEl.hidden = true
    overlayEl.innerHTML = ''
    document.documentElement.classList.remove('has-skn-modal')
  }

  async function openLegalModal(tabId = 'terms') {
    activeLegalTab = LEGAL_TABS.some((t) => t.id === tabId) ? tabId : 'terms'
    const cfg = await refreshConfig()
    const el = ensureOverlay()
    el.setAttribute('aria-label', 'Thông tin pháp lý và liên hệ LuuKyNiem.com')
    el.innerHTML = `<div class="skn-modal-card skn-legal-modal">
      <div class="skn-modal-head">
        <div>
          <p class="skn-modal-eyebrow">LuuKyNiem.com</p>
          <h2>Pháp lý &amp; Chính sách</h2>
        </div>
        <button type="button" class="skn-modal-close" data-skn-close aria-label="Đóng">Đóng ×</button>
      </div>
      <div class="skn-legal-tabs" role="tablist" aria-label="Chọn mục pháp lý">
        ${LEGAL_TABS.map(
          (t) =>
            `<button type="button" role="tab" class="skn-legal-tab" data-legal-tab="${t.id}" aria-selected="${activeLegalTab === t.id}">${escapeHtml(t.label)}</button>`,
        ).join('')}
      </div>
      <div class="skn-modal-body">${renderLegalTabContent(activeLegalTab, cfg)}</div>
    </div>`
    el.hidden = false
    document.documentElement.classList.add('has-skn-modal')
  }

  async function openPaymentGuideModal(album = null) {
    const cfg = await refreshConfig()
    const el = ensureOverlay()
    const planName = album?.planName || cfg.defaultPlanName || DEFAULT_SITE_CONFIG.defaultPlanName
    const priceVnd = Number(album?.priceVnd || cfg.defaultPriceVnd || 0)
    const transferPrefix = String(cfg.bankTransferPrefix || 'SKN').trim()
    const memo = album?.id ? `${transferPrefix} ${album.id.slice(0, 18)}` : `${transferPrefix} KICHHOAT`
    const qrUrl = sanitizeUrl(cfg.bankQrUrl || '')
    const qrPayload = String(cfg.bankQrPayload || '').trim()

    el.setAttribute('aria-label', 'Hướng dẫn mở khóa trang kỷ niệm')
    el.innerHTML = `<div class="skn-modal-card skn-share-modal">
      <div class="skn-modal-head">
        <div>
          <p class="skn-modal-eyebrow">Trang dùng thử (Chưa mở khóa)</p>
          <h2>Kích hoạt chia sẻ công khai</h2>
        </div>
        <button type="button" class="skn-modal-close" data-skn-close aria-label="Đóng">Đóng ×</button>
      </div>
      <div class="skn-modal-body">
        <p class="skn-share-intro">
          Bạn vẫn có thể tạo, chỉnh sửa và xem trước trang kỷ niệm bình thường. Để mở khóa <strong>đường dẫn &amp; mã QR công khai</strong> gửi cho khách không cần đăng nhập, vui lòng hoàn tất thanh toán theo thông tin bên dưới.
        </p>
        <div class="skn-pay-box">
          <div class="skn-pay-row"><span>Gói dịch vụ</span><strong>${escapeHtml(planName)}</strong></div>
          <div class="skn-pay-row"><span>Số tiền</span><strong class="skn-pay-price">${escapeHtml(formatVnd(priceVnd))}</strong></div>
          <div class="skn-pay-row"><span>Ngân hàng</span><strong>${escapeHtml(cfg.bankName || 'Đang cập nhật')}</strong></div>
          <div class="skn-pay-row">
            <span>Số tài khoản</span>
            <div class="skn-inline-copy">
              <strong>${escapeHtml(cfg.bankAccountNumber || 'Đang cập nhật')}</strong>
              ${
                cfg.bankAccountNumber && cfg.bankAccountNumber !== 'Đang cập nhật'
                  ? `<button type="button" class="skn-mini-btn" data-copy-text="${escapeHtml(cfg.bankAccountNumber)}">Chép</button>`
                  : ''
              }
            </div>
          </div>
          <div class="skn-pay-row"><span>Chủ tài khoản</span><strong>${escapeHtml(cfg.bankAccountHolder || 'Đang cập nhật')}</strong></div>
          <div class="skn-pay-row">
            <span>Nội dung CK</span>
            <div class="skn-inline-copy">
              <code>${escapeHtml(memo)}</code>
              <button type="button" class="skn-mini-btn" data-copy-text="${escapeHtml(memo)}">Chép</button>
            </div>
          </div>
        </div>
        ${
          qrUrl
            ? `<div class="skn-qr-box"><img src="${escapeHtml(qrUrl)}" alt="Mã QR chuyển khoản thanh toán" class="skn-qr-img" /><span>Quét mã QR để chuyển khoản nhanh</span></div>`
            : qrPayload
              ? `<div class="skn-qr-box"><canvas data-pay-qr></canvas><span>Quét mã QR chuyển khoản</span></div>`
              : `<div class="skn-pay-noqr">Chưa gắn ảnh mã QR chuyển khoản. Bạn có thể sao chép số tài khoản &amp; nội dung chuyển khoản phía trên để thanh toán.</div>`
        }
        <p class="skn-share-status" role="status" data-skn-status></p>
        <p class="skn-legal-note">Sau khi chuyển khoản, quản trị viên sẽ kích hoạt trang của bạn ngay trong hệ thống. Cần hỗ trợ? <button type="button" class="skn-inline-link" data-open-legal="contact">Xem thông tin liên hệ</button>.</p>
      </div>
    </div>`
    el.hidden = false
    document.documentElement.classList.add('has-skn-modal')

    if (!qrUrl && qrPayload) {
      const canvas = el.querySelector('[data-pay-qr]')
      if (canvas) {
        try {
          drawQrToCanvas(canvas, qrPayload, { size: 220, quietZone: 4 })
        } catch {
          // Bỏ qua nếu payload QR vượt quá dung lượng
        }
      }
    }
  }

  async function openShareModal(album) {
    if (!album?.id) return
    if (album.category === 'solo') {
      const el = ensureOverlay()
      el.setAttribute('aria-label', 'Album riêng tư')
      el.innerHTML = `<div class="skn-modal-card skn-share-modal">
        <div class="skn-modal-head">
          <div>
            <p class="skn-modal-eyebrow">Ngăn Bản thân</p>
            <h2>Không hỗ trợ chia sẻ công khai</h2>
          </div>
          <button type="button" class="skn-modal-close" data-skn-close aria-label="Đóng">Đóng ×</button>
        </div>
        <div class="skn-modal-body">
          <p class="skn-share-intro">Các kỷ niệm thuộc ngăn <strong>Bản thân</strong> luôn được giữ kín tuyệt đối cho riêng bạn. Hãy chuyển sang ngăn Cặp đôi, Gia đình, Bạn bè hoặc Thú cưng nếu muốn chia sẻ công khai.</p>
        </div>
      </div>`
      el.hidden = false
      document.documentElement.classList.add('has-skn-modal')
      return
    }

    if (album.isPaid !== true) {
      await openPaymentGuideModal(album)
      return
    }

    const shareUrl = buildPublicAlbumUrl(album.id)
    const isPrivateShare = album.shareMode === 'private'
    const hasEncryptedMedia = Boolean(
      album.mediaVisibility === 'encrypted' ||
        album.coverMedia?.isEncrypted === true ||
        (Array.isArray(album.gallery) && album.gallery.some((ph) => ph?.media?.isEncrypted === true)),
    )
    const el = ensureOverlay()
    el.setAttribute('aria-label', 'Chia sẻ trang kỷ niệm công khai')
    el.innerHTML = `<div class="skn-modal-card skn-share-modal">
      <div class="skn-modal-head">
        <div>
          <p class="skn-modal-eyebrow">${isPrivateShare ? 'Cần mở quyền xem công khai' : 'Đã mở khóa công khai'}</p>
          <h2>Chia sẻ trang kỷ niệm</h2>
        </div>
        <button type="button" class="skn-modal-close" data-skn-close aria-label="Đóng">Đóng ×</button>
      </div>
      <div class="skn-modal-body">
        ${
          isPrivateShare
            ? `<div class="skn-share-warn" role="alert">
                <p>Trang này đã mở khóa nhưng đang để ở chế độ <strong>Chỉ mình tôi xem</strong>. Khách quét mã QR hoặc mở đường dẫn sẽ chưa xem được nội dung.</p>
                <button type="button" class="skn-btn skn-btn-primary skn-btn-sm" data-unlock-share-mode="${escapeHtml(album.id)}">Bật chia sẻ bằng đường dẫn &amp; mã QR</button>
              </div>`
            : `<p class="skn-share-intro">Bất kỳ ai có đường dẫn hoặc mã QR dưới đây đều xem được <strong>“${escapeHtml(album.title || 'Trang kỷ niệm')}”</strong> mà không cần đăng nhập. Chỉ bạn mới có quyền chỉnh sửa hoặc xóa.</p>`
        }
        ${
          hasEncryptedMedia
            ? `<div class="skn-share-warn is-subtle">
                <p>Lưu ý: Một số ảnh trong album đang bật <strong>Bảo vệ riêng tư (mã hóa)</strong>. Khách chưa đăng nhập sẽ chưa xem được các ảnh đó — hãy đổi sang chế độ hiển thị bình thường nếu muốn khách xem đầy đủ.</p>
              </div>`
            : ''
        }
        <div class="skn-qr-box">
          <canvas data-share-qr width="240" height="240" aria-label="Mã QR dẫn tới trang kỷ niệm"></canvas>
          <span>Quét mã QR để mở ngay trên điện thoại</span>
        </div>
        <div class="skn-share-url-row">
          <input type="text" readonly value="${escapeHtml(shareUrl)}" aria-label="Đường dẫn chia sẻ công khai" data-share-url-input />
          <button type="button" class="skn-btn skn-btn-primary" data-copy-text="${escapeHtml(shareUrl)}">Sao chép đường dẫn</button>
        </div>
        <div class="skn-share-actions">
          <button type="button" class="skn-btn" data-download-qr="${escapeHtml(shareUrl)}" data-qr-filename="luukyniem-${escapeHtml(album.id.slice(0, 24))}.png">Tải mã QR về máy (PNG)</button>
          <button type="button" class="skn-btn skn-btn-ghost" data-preview-as-guest="${escapeHtml(album.id)}">Xem thử như khách</button>
        </div>
        <p class="skn-share-status" role="status" data-skn-status></p>
      </div>
    </div>`
    el.hidden = false
    document.documentElement.classList.add('has-skn-modal')

    const canvas = el.querySelector('[data-share-qr]')
    if (canvas) {
      try {
        drawQrToCanvas(canvas, shareUrl, { size: 240, quietZone: 4 })
      } catch (err) {
        const statusEl = el.querySelector('[data-skn-status]')
        if (statusEl) statusEl.textContent = err?.message || 'Không thể tạo mã QR.'
      }
    }
  }

  function ensureLegalBar() {
    if (legalBarEl && legalBarEl.isConnected) return legalBarEl
    legalBarEl = document.createElement('div')
    legalBarEl.className = 'skn-legal-bar'
    legalBarEl.setAttribute('role', 'contentinfo')
    legalBarEl.innerHTML = `<div class="skn-legal-bar-inner">
      <span class="skn-legal-copy">© ${new Date().getFullYear()} LuuKyNiem.com</span>
      ${renderLegalLinksRow()}
    </div>`
    const main = document.querySelector('main')
    if (main && main.parentNode) {
      main.parentNode.insertBefore(legalBarEl, main.nextSibling)
    } else {
      document.body.appendChild(legalBarEl)
    }
    return legalBarEl
  }

  function mountCookieBanner() {
    try {
      if (globalThis.localStorage?.getItem(COOKIE_CONSENT_KEY)) return
    } catch {
      return
    }
    if (cookieBannerEl && cookieBannerEl.isConnected) return
    cookieBannerEl = document.createElement('aside')
    cookieBannerEl.className = 'skn-cookie-banner'
    cookieBannerEl.setAttribute('role', 'region')
    cookieBannerEl.setAttribute('aria-label', 'Thông báo Cookie và lưu trữ cục bộ')
    cookieBannerEl.innerHTML = `<p>
      LuuKyNiem.com sử dụng Cookie/LocalStorage thiết yếu để duy trì phiên đăng nhập Firebase và lưu tùy chọn giao diện của bạn.
      <button type="button" class="skn-inline-link" data-open-legal="privacy">Xem chi tiết</button>
    </p>
    <div class="skn-cookie-actions">
      <button type="button" class="skn-btn skn-btn-primary skn-btn-sm" data-cookie-accept>Đồng ý</button>
    </div>`
    document.body.appendChild(cookieBannerEl)
  }

  async function copyText(text, statusEl) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        const tmp = document.createElement('textarea')
        tmp.value = text
        tmp.style.position = 'fixed'
        tmp.style.opacity = '0'
        document.body.appendChild(tmp)
        tmp.select()
        document.execCommand('copy')
        tmp.remove()
      }
      if (statusEl) statusEl.textContent = 'Đã sao chép vào bộ nhớ tạm.'
    } catch {
      if (statusEl) statusEl.textContent = 'Không thể tự động sao chép, vui lòng bôi đen để chép.'
    }
  }

  function resolveAlbumById(albumId) {
    const appState = context?.getService?.('appState')
    const list = appState?.allAlbums || []
    return list.find((a) => a.id === albumId) || null
  }

  function bindGlobalEvents() {
    if (eventsBound || typeof document === 'undefined') return
    eventsBound = true

    document.addEventListener('click', (e) => {
      const legalBtn = e.target.closest('[data-open-legal]')
      if (legalBtn) {
        e.preventDefault()
        openLegalModal(legalBtn.dataset.openLegal || 'terms')
        return
      }
      const tabBtn = e.target.closest('[data-legal-tab]')
      if (tabBtn) {
        openLegalModal(tabBtn.dataset.legalTab)
        return
      }
      const shareBtn = e.target.closest('[data-open-share]')
      if (shareBtn) {
        e.preventDefault()
        const album = resolveAlbumById(shareBtn.dataset.openShare)
        if (album) openShareModal(album)
        return
      }
      const payBtn = e.target.closest('[data-open-payment]')
      if (payBtn) {
        e.preventDefault()
        const album = resolveAlbumById(payBtn.dataset.openPayment)
        openPaymentGuideModal(album)
        return
      }
      if (e.target.closest('[data-skn-close]') || (overlayEl && e.target === overlayEl)) {
        closeModal()
        return
      }
      const copyBtn = e.target.closest('[data-copy-text]')
      if (copyBtn) {
        const statusEl = overlayEl?.querySelector('[data-skn-status]')
        copyText(copyBtn.dataset.copyText || '', statusEl)
        return
      }
      const dlBtn = e.target.closest('[data-download-qr]')
      if (dlBtn) {
        const statusEl = overlayEl?.querySelector('[data-skn-status]')
        try {
          downloadQrPng(dlBtn.dataset.downloadQr || '', dlBtn.dataset.qrFilename || 'luukyniem-qr.png')
          if (statusEl) statusEl.textContent = 'Đã tải mã QR sắc nét (PNG) về máy.'
        } catch (err) {
          if (statusEl) statusEl.textContent = err?.message || 'Không thể tải mã QR.'
        }
        return
      }
      const previewGuestBtn = e.target.closest('[data-preview-as-guest]')
      if (previewGuestBtn) {
        const album = resolveAlbumById(previewGuestBtn.dataset.previewAsGuest)
        const appState = context?.getService?.('appState')
        if (album && typeof appState?.enterGuestPreview === 'function') {
          closeModal()
          appState.enterGuestPreview(album)
        }
        return
      }
      const unlockShareBtn = e.target.closest('[data-unlock-share-mode]')
      if (unlockShareBtn) {
        const albumId = unlockShareBtn.dataset.unlockShareMode
        const album = resolveAlbumById(albumId)
        const statusEl = overlayEl?.querySelector('[data-skn-status]')
        if (album && album.category !== 'solo' && storage?.saveAlbum) {
          unlockShareBtn.disabled = true
          storage
            .saveAlbum({ ...album, shareMode: 'linked' })
            .then(async (saved) => {
              const appState = context?.getService?.('appState')
              if (typeof appState?.reloadAlbums === 'function') {
                await appState.reloadAlbums()
              }
              await openShareModal({ ...album, ...saved, shareMode: 'linked' })
              const nextStatus = overlayEl?.querySelector('[data-skn-status]')
              if (nextStatus) {
                nextStatus.textContent = 'Đã bật chia sẻ công khai bằng đường dẫn & mã QR. Bạn có thể gửi ngay!'
              }
            })
            .catch((err) => {
              unlockShareBtn.disabled = false
              if (statusEl) {
                statusEl.textContent = err?.message || 'Không thể bật chia sẻ lúc này.'
              }
            })
        }
        return
      }
      if (e.target.closest('[data-cookie-accept]')) {
        try {
          globalThis.localStorage?.setItem(
            COOKIE_CONSENT_KEY,
            JSON.stringify({ acceptedAt: new Date().toISOString(), version: CURRENT_TERMS_VERSION }),
          )
        } catch {
          // Bỏ qua khi trình duyệt chặn localStorage
        }
        cookieBannerEl?.remove()
        cookieBannerEl = null
      }
    })

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlayEl && !overlayEl.hidden) {
        closeModal()
      }
    })
  }

  if (typeof document !== 'undefined') {
    bindGlobalEvents()
    ensureLegalBar()
    mountCookieBanner()
  }

  return {
    openLegalModal,
    openShareModal,
    openPaymentGuideModal,
    closeModal,
    refreshConfig,
    getConfig: () => cachedConfig,
    renderLegalLinksRow,
    buildPublicAlbumUrl,
  }
}
