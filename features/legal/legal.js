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
  bankTransferPrefix: 'LKN',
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

function termLink(label, query = `${label} là gì`) {
  const url = `https://www.google.com/search?q=${encodeURIComponent(query)}`
  return `<a class="skn-term-link" href="${url}" target="_blank" rel="noopener noreferrer" title="Bấm để xem giải thích về ${escapeHtml(label)} trên Google">${escapeHtml(label)}</a>`
}

function renderLegalTabContent(tabId, cfg) {
  const emailDisplay = cfg.supportEmail
    ? `<a href="mailto:${escapeHtml(cfg.supportEmail)}">${escapeHtml(cfg.supportEmail)}</a>`
    : 'Chưa cập nhật (quản trị viên sẽ bổ sung trong trang quản trị)'

  if (tabId === 'privacy') {
    return `<div class="skn-legal-doc">
      <h3>Chính sách bảo mật &amp; Bảo vệ thông tin cá nhân</h3>
      <p class="skn-legal-meta">Áp dụng theo ${termLink('Nghị định 13/2023/NĐ-CP', 'Nghị định 13/2023/NĐ-CP bảo vệ dữ liệu cá nhân là gì')} · Phiên bản ${escapeHtml(CURRENT_TERMS_VERSION)}</p>
      <p class="skn-legal-note">Mẹo nhỏ: Những từ gạch chân nét đứt có thể <strong>bấm vào</strong> để mở Google xem giải thích dễ hiểu hơn.</p>
      <h4>1. Chúng tôi không bán hay lộ thông tin của bạn</h4>
      <p>LuuKyNiem.com chỉ dùng thông tin cơ bản (tên hiển thị, Gmail liên kết và ảnh bạn tải lên) để trang hoạt động bình thường cho chính bạn. Chúng tôi <strong>không bán, không trao đổi và không cho thuê</strong> thông tin của bạn cho quảng cáo.</p>
      <h4>2. Tự xóa vị trí chụp ảnh &amp; Khóa kín ảnh riêng tư</h4>
      <p>Trước khi gửi lên kho lưu trữ ${termLink('Cloudflare R2', 'Cloudflare R2 là gì')}, ảnh được tự thu nhỏ ngay trên máy bạn và xóa bỏ thông tin vị trí/máy ảnh (${termLink('EXIF/GPS', 'dữ liệu EXIF GPS trong ảnh là gì')}) để người lạ không dò ra nơi bạn chụp. Với ngăn riêng tư, ảnh còn được khóa bằng công nghệ mã hóa ${termLink('AES-GCM', 'mã hóa AES-GCM là gì')} kiểu ${termLink('Zero-Knowledge', 'bảo mật Zero-Knowledge là gì')} (chỉ mình bạn có chìa mở).</p>
      <h4>3. Bộ nhớ tạm trên trình duyệt</h4>
      <p>Trang dùng ${termLink('Cookie', 'Cookie trên trình duyệt web là gì')}, ${termLink('LocalStorage', 'LocalStorage là gì')} và ${termLink('IndexedDB', 'IndexedDB là gì')} chỉ để nhớ trạng thái đăng nhập (${termLink('Firebase', 'Firebase là gì')}), màu giao diện bạn chọn và lựa chọn tắt/bật thông báo cookie. Chúng tôi không gắn công cụ theo dõi quảng cáo.</p>
      <h4>4. Bạn hoàn toàn làm chủ dữ liệu của mình</h4>
      <p>Theo ${termLink('Nghị định 13/2023/NĐ-CP', 'Nghị định 13/2023/NĐ-CP bảo vệ dữ liệu cá nhân là gì')}, bạn có quyền xem lại, sửa, tải bản sao lưu hoặc <strong>yêu cầu xóa tài khoản cùng toàn bộ ảnh</strong> lưu trên ${termLink('Cloudflare R2', 'Cloudflare R2 là gì')} và ${termLink('Firestore', 'Firebase Firestore là gì')} bất kỳ lúc nào qua mục <em>Liên hệ &amp; Pháp lý</em>.</p>
    </div>`
  }

  if (tabId === 'copyright') {
    return `<div class="skn-legal-doc">
      <h3>Quy định Bản quyền &amp; Nội dung bị cấm</h3>
      <p class="skn-legal-meta">Tuân thủ pháp luật Việt Nam</p>
      <h4>1. Bạn chịu trách nhiệm với ảnh mình đăng</h4>
      <p>Ảnh, video, nhạc và chữ bạn tải lên cần thuộc sở hữu của bạn hoặc được người liên quan đồng ý. Bạn tự chịu trách nhiệm nếu nội dung đăng tải vi phạm quyền lợi của người khác.</p>
      <h4>2. Không được đăng các nội dung sau</h4>
      <ul>
        <li>Nội dung trái pháp luật Việt Nam, kích động bạo lực hoặc gây chia rẽ.</li>
        <li>Nội dung đồi trụy, trái thuần phong mỹ tục, xâm hại trẻ em hoặc đời tư người khác.</li>
        <li>Nội dung vu khống, bôi nhọ, giả mạo người khác hoặc chứa mã độc, lừa đảo.</li>
        <li>Nội dung lấy cắp bản quyền, logo hoặc tác phẩm của bên thứ ba.</li>
      </ul>
      <h4>3. Cách xử lý khi có vi phạm</h4>
      <p>Nếu nhận được báo cáo hợp lệ, LuuKyNiem.com có thể tạm khóa trang hoặc tài khoản vi phạm, tắt chia sẻ công khai và phối hợp với cơ quan chức năng khi được yêu cầu.</p>
    </div>`
  }

  if (tabId === 'contact') {
    return `<div class="skn-legal-doc">
      <h3>Thông tin Chủ sở hữu &amp; Liên hệ</h3>
      <p class="skn-legal-meta">Cần hỗ trợ, báo bản quyền hoặc yêu cầu xóa dữ liệu cá nhân, vui lòng liên hệ:</p>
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
      <p class="skn-legal-note">Yêu cầu về bảo mật và xóa dữ liệu cá nhân (theo ${termLink('Nghị định 13/2023/NĐ-CP', 'Nghị định 13/2023/NĐ-CP bảo vệ dữ liệu cá nhân là gì')}) sẽ được phản hồi trong 72 giờ làm việc sau khi xác nhận đúng chủ tài khoản.</p>
    </div>`
  }

  return `<div class="skn-legal-doc">
    <h3>Điều khoản sử dụng</h3>
    <p class="skn-legal-meta">Trang web: ${escapeHtml(PUBLIC_BASE_URL)} · Phiên bản ${escapeHtml(CURRENT_TERMS_VERSION)}</p>
    <p class="skn-legal-note">Mẹo nhỏ: Nếu gặp thuật ngữ gạch chân nét đứt, bạn hãy <strong>bấm vào chữ đó</strong> để mở Google xem giải thích.</p>
    <h4>1. Dịch vụ dùng để làm gì?</h4>
    <p>LuuKyNiem.com là nơi giúp bạn tạo và lưu giữ trang ảnh kỷ niệm (cá nhân, cặp đôi, gia đình, bạn bè, thú cưng). Bạn có thể giữ riêng tư hoặc chia sẻ cho người khác qua đường link và ${termLink('mã QR', 'mã QR là gì')}.</p>
    <h4>2. Giữ an toàn tài khoản</h4>
    <p>Bạn tự bảo quản mật khẩu đăng nhập, mật khẩu ngăn riêng tư và mã khôi phục. Tài khoản mới có sẵn dung lượng dùng thử miễn phí và có thể mở rộng khi cần.</p>
    <h4>3. Lưu ảnh &amp; Chia sẻ trang</h4>
    <p>Bạn có thể thử tạo và xem trước ngay. Khi trang được bật chia sẻ, người có đường dẫn <code>${escapeHtml(PUBLIC_BASE_URL)}/?id=...</code> hoặc ${termLink('mã QR', 'mã QR là gì')} sẽ xem được mà không cần đăng nhập. Chỉ riêng bạn mới sửa hoặc xóa được trang của mình.</p>
    <h4>4. Cập nhật quy định</h4>
    <p>Khi có thay đổi để phù hợp pháp luật hoặc thêm tính năng mới, chúng tôi sẽ cập nhật tại đây. Việc bạn tiếp tục dùng trang đồng nghĩa với việc đồng ý với bản mới.</p>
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
          <h4>Ảnh cá nhân của tôi có bị lộ vị trí hay bán cho bên thứ ba?</h4>
          <p>Không. Ảnh được thu nhỏ và xóa sạch thông tin vị trí (${termLink('EXIF/GPS', 'dữ liệu EXIF GPS trong ảnh là gì')}) ngay trên máy bạn trước khi tải lên. Ngăn riêng tư còn được khóa bằng ${termLink('AES-GCM', 'mã hóa AES-GCM là gì')} chuẩn ${termLink('Zero-Knowledge', 'bảo mật Zero-Knowledge là gì')}.</p>
          <h4>Người nhận mã QR có cần tạo tài khoản để xem không?</h4>
          <p>Không cần. Ai quét ${termLink('mã QR', 'mã QR là gì')} hoặc mở đường link bạn gửi đều xem được ngay trên điện thoại hoặc máy tính.</p>
          <h4>Tôi có thể tự xóa tài khoản và dữ liệu của mình không?</h4>
          <p>Có. Bạn vào <strong>Cài đặt tài khoản</strong> trong Menu để gửi yêu cầu xóa tài khoản cùng dữ liệu theo ${termLink('Nghị định 13/2023/NĐ-CP', 'Nghị định 13/2023/NĐ-CP bảo vệ dữ liệu cá nhân là gì')}.</p>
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
    const transferPrefix = String(cfg.bankTransferPrefix || 'LKN').trim()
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
                <code>${escapeHtml(String(cfg.bankTransferPrefix || 'LKN').trim())} VIP</code>
                <button type="button" class="skn-mini-btn" data-copy-text="${escapeHtml(String(cfg.bankTransferPrefix || 'LKN').trim())} VIP">Chép</button>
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

  function isFilledInfo(val) {
    const s = String(val || '').trim()
    return Boolean(s && !/^đang cập nhật/i.test(s) && !/^chủ sở hữu lưu kỷ niệm \(cập nhật/i.test(s))
  }

  function renderFooterContent() {
    if (!legalBarEl) return
    const cfg = cachedConfig
    const hasPhone = isFilledInfo(cfg.supportPhone)
    const hasEmail = isFilledInfo(cfg.supportEmail)
    const hasAddress = isFilledInfo(cfg.address)
    const hasTaxCode = isFilledInfo(cfg.taxCode)
    const hasOwner = isFilledInfo(cfg.ownerName)
    const contactItems = [
      hasPhone ? `<li><span>Điện thoại / Zalo:</span> <strong>${escapeHtml(cfg.supportPhone)}</strong></li>` : '',
      hasEmail ? `<li><span>Email:</span> <a href="mailto:${escapeHtml(cfg.supportEmail)}">${escapeHtml(cfg.supportEmail)}</a></li>` : '',
      hasAddress ? `<li><span>Địa chỉ:</span> ${escapeHtml(cfg.address)}</li>` : '',
    ].filter(Boolean).join('')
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
        <p class="skn-footer-tagline">Lưu ảnh kỷ niệm riêng tư, chia sẻ qua link &amp; mã QR.</p>
        ${contactItems ? `<ul class="skn-footer-contact">${contactItems}</ul>` : ''}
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
        ${hasOwner ? `<p class="skn-footer-meta"><strong>Đơn vị:</strong> ${escapeHtml(cfg.ownerName)}</p>` : ''}
        ${hasTaxCode ? `<p class="skn-footer-meta"><strong>MST:</strong> ${escapeHtml(cfg.taxCode)}</p>` : ''}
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
        <strong>Cookie &amp; quyền riêng tư:</strong> Trang dùng bộ nhớ tạm để giữ đăng nhập và lưu giao diện, không theo dõi quảng cáo.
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
    let isPublicGiftView = document.documentElement.classList.contains('is-public-guest-view')
    if (!isPublicGiftView) {
      try {
        isPublicGiftView = Boolean(new URLSearchParams(globalThis.location?.search || '').get('id')?.trim())
      } catch {
        // ignore
      }
    }
    if (!isPublicGiftView) {
      ensureLegalBar()
      mountCookieBanner()
    }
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
