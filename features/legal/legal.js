// Feature Legal, Cookie Banner, Share/QR Modal & Payment Guide Modal for LuuKyNiem.com
// Tuân thủ Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân và CSP nghiêm ngặt (không dùng API ngoài).

import { escapeHtml, renderBrandLogoSvg, sanitizeUrl } from '../../core/dom.js'
import { downloadQrPng, drawQrToCanvas } from '../../core/qr.js'

const COOKIE_CONSENT_KEY = 'skn_cookie_consent_v1'
export const CURRENT_TERMS_VERSION = '2026-12-v1'
export const PUBLIC_BASE_URL = 'https://luukyniem.com'

export const DEFAULT_PLANS = Object.freeze([
  {
    id: 'standard',
    name: 'Tiêu chuẩn',
    priceVnd: 99000,
    badge: 'Khởi đầu',
    desc: 'Phù hợp lưu giữ kỷ niệm cá nhân, cặp đôi hoặc chuyến đi ngắn ngày.',
    features: [
      'Tạo trang kỷ niệm không quảng cáo',
      'Chia sẻ đường dẫn & mã QR cơ bản',
      'Lưu trữ ảnh sắc nét đã xóa EXIF/GPS',
      'Tùy chỉnh màu nền & phông chữ',
    ],
  },
  {
    id: 'pro',
    name: 'Nâng cao',
    priceVnd: 199000,
    badge: 'Phổ biến',
    desc: 'Dành cho gia đình, nhóm bạn và các cột mốc đáng nhớ cần nhiều không gian.',
    features: [
      'Toàn bộ quyền lợi gói Tiêu chuẩn',
      'Mở rộng dung lượng ảnh & video kỷ niệm',
      'Bật nhạc nền & hiệu ứng hạt bay riêng',
      'Liên kết hai chiều theo từng ngăn riêng',
    ],
  },
  {
    id: 'vip',
    name: 'VIP',
    priceVnd: 299000,
    badge: 'Đang trải nghiệm miễn phí',
    desc: 'Trọn vẹn đặc quyền Lưu Kỷ Niệm, bảo mật cao và ưu tiên hỗ trợ trực tiếp.',
    features: [
      'Toàn bộ quyền lợi gói Nâng cao',
      'Không giới hạn chia sẻ Link & tải mã QR PNG sắc nét',
      'Mã hóa đầu cuối Zero-Knowledge cho ngăn Riêng tư',
      'Hỗ trợ thiết lập & khôi phục dữ liệu ưu tiên',
    ],
  },
])

export function normalizePlans(rawPlans) {
  if (!Array.isArray(rawPlans) || !rawPlans.length) {
    return DEFAULT_PLANS.map((p) => ({ ...p, features: [...p.features] }))
  }
  return rawPlans.slice(0, 5).map((p, idx) => {
    const fb = DEFAULT_PLANS[idx] || DEFAULT_PLANS[DEFAULT_PLANS.length - 1]
    return {
      id: String(p?.id || fb.id).trim().slice(0, 24) || fb.id,
      name: String(p?.name || fb.name).trim().slice(0, 60) || fb.name,
      priceVnd: Math.max(0, Number.isFinite(Number(p?.priceVnd)) ? Number(p.priceVnd) : fb.priceVnd),
      badge: String(p?.badge ?? fb.badge).trim().slice(0, 40),
      desc: String(p?.desc ?? fb.desc).trim().slice(0, 180),
      features: Array.isArray(p?.features) && p.features.length
        ? p.features.slice(0, 12).map((f) => String(f || '').trim()).filter(Boolean)
        : [...fb.features],
    }
  })
}

export const DEFAULT_SITE_CONFIG = Object.freeze({
  brandName: 'Lưu Kỷ Niệm (LuuKyNiem.com)',
  ownerName: 'Chủ sở hữu Lưu Kỷ Niệm (cập nhật trong trang Admin)',
  taxCode: 'Đang cập nhật',
  supportEmail: '',
  supportPhone: 'Đang cập nhật (Zalo / SĐT)',
  address: 'Đang cập nhật',
  defaultPlanName: 'Gói Mở Khóa Trang Kỷ Niệm',
  defaultPriceVnd: 99000,
  billingEnabled: false,
  activePlanNotice: 'Đang miễn phí trải nghiệm 100% đặc quyền VIP trong giai đoạn ra mắt',
  plans: DEFAULT_PLANS,
  bankName: 'Đang cập nhật',
  bankAccountNumber: 'Đang cập nhật',
  bankAccountHolder: 'Đang cập nhật',
  bankTransferPrefix: 'SKN',
  bankQrUrl: '',
  bankQrPayload: '',
  siteLocked: false,
  maintenanceMessage: '',
  bctBadgeEnabled: false,
  bctBadgeUrl: '',
  bctBadgeLink: '',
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
    <p>LuuKyNiem.com cung cấp không gian tạo và lưu giữ không gian kỷ niệm trực tuyến (bản thân, cặp đôi, gia đình, bạn bè, thú cưng) cùng tính năng chia sẻ trang công khai bằng đường dẫn và mã QR sau khi kích hoạt gói.</p>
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
        const normalizeBrandText = (val, fallback) => {
          const raw = String(val || fallback || '').trim()
          return raw
            .replace(/SỔ KỶ NIỆM/g, 'LƯU KỶ NIỆM')
            .replace(/Sổ Kỷ Niệm/g, 'Lưu Kỷ Niệm')
            .replace(/sổ kỷ niệm/gi, 'Lưu Kỷ Niệm')
        }
        cachedConfig = {
          ...DEFAULT_SITE_CONFIG,
          ...loaded,
          brandName: normalizeBrandText(loaded.brandName, DEFAULT_SITE_CONFIG.brandName),
          ownerName: normalizeBrandText(loaded.ownerName, DEFAULT_SITE_CONFIG.ownerName),
          billingEnabled: Boolean(loaded.billingEnabled === true),
          siteLocked: Boolean(loaded.siteLocked === true),
          bctBadgeEnabled: Boolean(loaded.bctBadgeEnabled === true),
          plans: normalizePlans(loaded.plans),
        }
        renderFooterContent()
        context?.emit?.('siteconfig:changed', cachedConfig)
      }
    } catch {
      // Giữ cấu hình mặc định an toàn khi offline
    }
    return cachedConfig
  }

  function isBillingEnabled() {
    return cachedConfig.billingEnabled === true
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

  function openGuideModal() {
    const el = ensureOverlay()
    el.setAttribute('aria-label', 'Hướng dẫn tạo trang kỷ niệm và chia sẻ mã QR')
    el.innerHTML = `<div class="skn-modal-card skn-legal-modal">
      <div class="skn-modal-head">
        <div>
          <p class="skn-modal-eyebrow">Bắt đầu nhanh</p>
          <h2>Hướng dẫn tạo trang &amp; mã QR</h2>
        </div>
        <button type="button" class="skn-modal-close" data-skn-close aria-label="Đóng">Đóng ×</button>
      </div>
      <div class="skn-modal-body">
        <div class="skn-legal-doc">
          <h3>Chỉ với 3 bước đơn giản</h3>
          <h4>Bước 1: Tạo trang kỷ niệm đầu tiên</h4>
          <p>Nhấn <strong>+ Đăng ảnh</strong> trên thanh menu, tải ảnh lên (hệ thống tự nén nhẹ và xóa định vị GPS/EXIF ngay trên trình duyệt), đặt tiêu đề và chọn ngăn phù hợp (Bản thân, Cặp đôi, Gia đình, Bạn bè, Thú cưng).</p>
          <h4>Bước 2: Tùy biến giao diện &amp; cảm xúc</h4>
          <p>Mở biểu tượng <strong>Menu 2 gạch</strong> ở góc trên bên phải để đổi màu nền, kiểu hiển thị, nhạc nền nhẹ và hiệu ứng hạt bay riêng cho trang kỷ niệm của bạn.</p>
          <h4>Bước 3: Chia sẻ đường dẫn &amp; mã QR</h4>
          <p>Mở chi tiết album (trừ ngăn Bản thân luôn giữ kín), chọn <strong>Chia sẻ &amp; Mã QR</strong> để sao chép đường dẫn <code>${escapeHtml(PUBLIC_BASE_URL)}/?id=...</code> hoặc tải ảnh mã QR sắc nét (PNG) về in thiệp, gửi người thân.</p>
          <p class="skn-legal-note">Bạn chưa có tài khoản? Khách mới vẫn có thể trải nghiệm thêm ảnh thử, chọn nhạc và đổi giao diện ngay tại trang chủ trước khi đăng ký lưu vĩnh viễn.</p>
        </div>
      </div>
    </div>`
    el.hidden = false
    document.documentElement.classList.add('has-skn-modal')
  }

  function openFaqModal() {
    const el = ensureOverlay()
    el.setAttribute('aria-label', 'Câu hỏi thường gặp về Lưu Kỷ Niệm')
    el.innerHTML = `<div class="skn-modal-card skn-legal-modal">
      <div class="skn-modal-head">
        <div>
          <p class="skn-modal-eyebrow">Hỗ trợ nhanh</p>
          <h2>Câu hỏi thường gặp (FAQ)</h2>
        </div>
        <button type="button" class="skn-modal-close" data-skn-close aria-label="Đóng">Đóng ×</button>
      </div>
      <div class="skn-modal-body">
        <div class="skn-legal-doc">
          <h4>Dùng thử có cần đăng ký trước không?</h4>
          <p>Không. Bạn có thể tự thêm ảnh thử, chọn nhạc nền và đổi giao diện xem trước ngay lập tức. Khi muốn lưu trữ đám mây lâu dài và tạo mã QR chia sẻ, hãy nhấn <strong>Đăng ký</strong> miễn phí.</p>
          <h4>Ảnh cá nhân của tôi có bị lộ định vị hay bán cho bên thứ ba?</h4>
          <p>Tuyệt đối không. Ảnh được nén và xóa sạch dữ liệu EXIF/GPS ngay trên máy của bạn trước khi tải lên. Với ngăn riêng tư, dữ liệu được mã hóa AES-GCM chuẩn Zero-Knowledge.</p>
          <h4>Người nhận mã QR có cần tạo tài khoản để xem không?</h4>
          <p>Không cần. Bất kỳ ai quét mã QR hoặc mở đường dẫn công khai bạn gửi đều có thể xem trang kỷ niệm đẹp mắt ngay trên điện thoại hoặc máy tính.</p>
          <h4>Tôi có thể tự xóa tài khoản và dữ liệu của mình không?</h4>
          <p>Có. Bạn có thể vào mục <strong>Cài đặt tài khoản</strong> trong Menu để gửi yêu cầu xóa tài khoản cùng dữ liệu theo Nghị định 13/2023/NĐ-CP.</p>
        </div>
      </div>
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

    if (isBillingEnabled() && album.isPaid !== true) {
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
    const eyebrowText = isPrivateShare
      ? 'Cần mở quyền xem công khai'
      : isBillingEnabled()
        ? 'Đã mở khóa công khai'
        : 'Giai đoạn ra mắt · Đặc quyền VIP miễn phí'
    el.innerHTML = `<div class="skn-modal-card skn-share-modal">
      <div class="skn-modal-head">
        <div>
          <p class="skn-modal-eyebrow">${eyebrowText}</p>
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

  async function openPlansModal() {
    const cfg = await refreshConfig()
    const el = ensureOverlay()
    const plans = normalizePlans(cfg.plans)
    const billingOn = cfg.billingEnabled === true
    const noticeText =
      String(cfg.activePlanNotice || '').trim() || DEFAULT_SITE_CONFIG.activePlanNotice
    const qrUrl = sanitizeUrl(cfg.bankQrUrl || '')
    const qrPayload = String(cfg.bankQrPayload || '').trim()

    el.setAttribute('aria-label', 'Bảng giá và Nâng cấp gói dịch vụ LuuKyNiem.com')
    el.innerHTML = `<div class="skn-modal-card skn-plans-modal">
      <div class="skn-modal-head">
        <div>
          <p class="skn-modal-eyebrow">Gói dịch vụ LuuKyNiem.com</p>
          <h2>Nâng cấp gói</h2>
        </div>
        <button type="button" class="skn-modal-close" data-skn-close aria-label="Đóng">Đóng ×</button>
      </div>
      <div class="skn-modal-body">
        ${
          billingOn
            ? `<p class="skn-plans-banner is-billing"><strong>Chế độ kích hoạt theo gói:</strong> Chọn gói phù hợp bên dưới và chuyển khoản để mở khóa toàn bộ tính năng.</p>`
            : `<p class="skn-plans-banner"><strong>Đang trải nghiệm đặc quyền VIP miễn phí:</strong> ${escapeHtml(noticeText)}. Mọi tài khoản hiện đều được mở sẵn Link &amp; Mã QR công khai.</p>`
        }
        <div class="skn-plans-grid">
          ${plans
            .map((pl) => {
              const isVip = pl.id === 'vip'
              const isPro = pl.id === 'pro'
              return `<article class="skn-plan-card${isVip ? ' is-vip' : isPro ? ' is-pro' : ''}">
                ${pl.badge ? `<span class="skn-plan-badge">${escapeHtml(pl.badge)}</span>` : ''}
                <h3>${escapeHtml(pl.name)}</h3>
                <div class="skn-plan-price">${escapeHtml(formatVnd(pl.priceVnd))}</div>
                <p class="skn-plan-desc">${escapeHtml(pl.desc || '')}</p>
                <ul class="skn-plan-features">
                  ${(pl.features || []).map((f) => `<li>${escapeHtml(f)}</li>`).join('')}
                </ul>
                <button type="button" class="skn-btn${isVip ? ' skn-btn-primary' : ''}" data-select-plan="${escapeHtml(pl.name)}">
                  ${!billingOn && isVip ? 'Đang kích hoạt miễn phí' : `Chọn gói ${escapeHtml(pl.name)}`}
                </button>
              </article>`
            })
            .join('')}
        </div>
        <div class="skn-plans-bank">
          <h3>Thông tin chuyển khoản ủng hộ / kích hoạt</h3>
          <div class="skn-pay-box" style="margin-bottom:0">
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
              <span>Cú pháp CK</span>
              <div class="skn-inline-copy">
                <code>${escapeHtml(String(cfg.bankTransferPrefix || 'SKN').trim())} VIP</code>
                <button type="button" class="skn-mini-btn" data-copy-text="${escapeHtml(String(cfg.bankTransferPrefix || 'SKN').trim())} VIP">Chép</button>
              </div>
            </div>
          </div>
          ${
            qrUrl
              ? `<div class="skn-qr-box" style="margin-top:12px;margin-bottom:0"><img src="${escapeHtml(qrUrl)}" alt="Mã QR chuyển khoản" class="skn-qr-img" /><span>Quét mã QR chuyển khoản</span></div>`
              : qrPayload
                ? `<div class="skn-qr-box" style="margin-top:12px;margin-bottom:0"><canvas data-plans-qr></canvas><span>Quét mã QR chuyển khoản</span></div>`
                : ''
          }
        </div>
        <p class="skn-share-status" role="status" data-skn-status></p>
      </div>
    </div>`
    el.hidden = false
    document.documentElement.classList.add('has-skn-modal')

    if (!qrUrl && qrPayload) {
      const canvas = el.querySelector('[data-plans-qr]')
      if (canvas) {
        try {
          drawQrToCanvas(canvas, qrPayload, { size: 200, quietZone: 4 })
        } catch {
          // ignore
        }
      }
    }
  }

  function renderFooterContent() {
    if (!legalBarEl) return
    const cfg = cachedConfig
    const emailDisplay = cfg.supportEmail
      ? `<a href="mailto:${escapeHtml(cfg.supportEmail)}">${escapeHtml(cfg.supportEmail)}</a>`
      : 'Đang cập nhật'
    const billingOn = isBillingEnabled()
    const bctImgUrl = sanitizeUrl(cfg.bctBadgeUrl || '')
    const bctLink = sanitizeUrl(cfg.bctBadgeLink || '')
    const bctHtml =
      cfg.bctBadgeEnabled === true && bctImgUrl
        ? `<div class="skn-bct-wrap">${
            bctLink
              ? `<a href="${escapeHtml(bctLink)}" target="_blank" rel="noopener noreferrer" class="skn-bct-badge" aria-label="Đã thông báo Bộ Công Thương"><img src="${escapeHtml(bctImgUrl)}" alt="Đã thông báo Bộ Công Thương" /></a>`
              : `<span class="skn-bct-badge"><img src="${escapeHtml(bctImgUrl)}" alt="Đã thông báo Bộ Công Thương" /></span>`
          }</div>`
        : ''

    legalBarEl.innerHTML = `<div class="skn-footer-grid">
      <div class="skn-footer-col skn-footer-brand">
        <a href="#work" class="skn-footer-logo">
          ${renderBrandLogoSvg({ size: 28, color: '#fff2a9' })}
          <span>Lưu Kỷ Niệm</span>
        </a>
        <p class="skn-footer-tagline">Lưu giữ trọn vẹn từng khoảnh khắc đáng nhớ và chia sẻ trang kỷ niệm tinh tế qua đường dẫn &amp; mã QR.</p>
        <ul class="skn-footer-contact">
          <li><span>Điện thoại / Zalo:</span> <strong>${escapeHtml(cfg.supportPhone || 'Đang cập nhật')}</strong></li>
          <li><span>Email:</span> ${emailDisplay}</li>
          <li><span>Địa chỉ:</span> ${escapeHtml(cfg.address || 'Đang cập nhật')}</li>
        </ul>
      </div>
      <div class="skn-footer-col">
        <h3>Về chúng tôi</h3>
        <ul>
          <li><button type="button" data-open-legal="contact">Giới thiệu &amp; Liên hệ</button></li>
          <li><button type="button" data-open-legal="terms">Điều khoản sử dụng</button></li>
          <li><button type="button" data-open-legal="privacy">Chính sách bảo mật (NĐ 13)</button></li>
          <li><button type="button" data-open-legal="copyright">Bản quyền &amp; Nội dung</button></li>
        </ul>
      </div>
      <div class="skn-footer-col">
        <h3>Hỗ trợ &amp; Công cụ</h3>
        <ul>
          <li><button type="button" data-open-guide>Hướng dẫn tạo trang &amp; QR</button></li>
          <li><button type="button" data-open-faq>Câu hỏi thường gặp (FAQ)</button></li>
          <li><a href="#post">Tạo trang kỷ niệm mới</a></li>
          ${billingOn ? '<li><button type="button" data-open-plans>Nâng cấp gói dịch vụ</button></li>' : ''}
        </ul>
      </div>
      <div class="skn-footer-col">
        <h3>Pháp lý &amp; Chứng nhận</h3>
        <p class="skn-footer-meta"><strong>Đơn vị:</strong> ${escapeHtml(cfg.ownerName || DEFAULT_SITE_CONFIG.ownerName)}</p>
        <p class="skn-footer-meta"><strong>MST:</strong> ${escapeHtml(cfg.taxCode || 'Đang cập nhật')}</p>
        <p class="skn-footer-meta"><strong>Website:</strong> ${escapeHtml(PUBLIC_BASE_URL.replace(/^https?:\/\//, ''))}</p>
        ${bctHtml}
      </div>
    </div>
    <div class="skn-footer-bottom">
      <span>© 2026 Lưu Kỷ Niệm. Bảo lưu mọi quyền.</span>
      <span>Bảo vệ dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP · Phiên bản ${escapeHtml(CURRENT_TERMS_VERSION)}</span>
    </div>`
  }

  function ensureLegalBar() {
    if (legalBarEl && legalBarEl.isConnected) return legalBarEl
    legalBarEl = document.createElement('div')
    legalBarEl.className = 'skn-legal-bar'
    legalBarEl.setAttribute('role', 'contentinfo')
    renderFooterContent()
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
    cookieBannerEl.innerHTML = `<div class="skn-cookie-inner">
      <p>
        <strong>Cookie &amp; quyền riêng tư:</strong> Lưu Kỷ Niệm sử dụng Cookie / LocalStorage thiết yếu để duy trì phiên đăng nhập và lưu tùy chọn giao diện của bạn — không theo dõi quảng cáo.
        <button type="button" class="skn-inline-link" data-open-legal="privacy">Chính sách bảo mật</button>
      </p>
      <div class="skn-cookie-actions">
        <button type="button" class="skn-btn skn-btn-ghost skn-btn-sm" data-cookie-decline>Không, cảm ơn</button>
        <button type="button" class="skn-btn skn-btn-primary skn-btn-sm" data-cookie-accept>Chấp nhận tất cả</button>
      </div>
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
      if (e.target.closest('[data-open-guide]')) {
        e.preventDefault()
        openGuideModal()
        return
      }
      if (e.target.closest('[data-open-faq]')) {
        e.preventDefault()
        openFaqModal()
        return
      }
      if (e.target.closest('[data-open-plans]')) {
        e.preventDefault()
        openPlansModal()
        return
      }
      const pickPlanBtn = e.target.closest('[data-select-plan]')
      if (pickPlanBtn) {
        const statusEl = overlayEl?.querySelector('[data-skn-status]')
        const name = pickPlanBtn.dataset.selectPlan || 'VIP'
        if (statusEl) {
          statusEl.textContent = isBillingEnabled()
            ? `Bạn đã chọn gói ${name}. Vui lòng chuyển khoản theo thông tin trên và liên hệ quản trị viên kích hoạt.`
            : `Hiện tại toàn bộ đặc quyền ${name} đang được mở miễn phí trong giai đoạn ra mắt. Bạn có thể tạo trang & chia sẻ mã QR ngay!`
        }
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
      if (e.target.closest('[data-cookie-accept]') || e.target.closest('[data-cookie-decline]')) {
        const choice = e.target.closest('[data-cookie-accept]') ? 'accepted' : 'essential_only'
        try {
          globalThis.localStorage?.setItem(
            COOKIE_CONSENT_KEY,
            JSON.stringify({
              choice,
              acceptedAt: new Date().toISOString(),
              version: CURRENT_TERMS_VERSION,
            }),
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
    refreshConfig().catch(() => {})
  }

  return {
    openLegalModal,
    openShareModal,
    openPaymentGuideModal,
    openPlansModal,
    closeModal,
    refreshConfig,
    isBillingEnabled,
    getConfig: () => cachedConfig,
    renderLegalLinksRow,
    buildPublicAlbumUrl,
  }
}
