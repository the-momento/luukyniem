// Trang Quản Trị Hệ Thống (Admin Dashboard — Zero-Knowledge):
// - Chỉ hiển thị siêu dữ liệu vận hành từ nhánh admin_quotas (không đọc được nội dung riêng tư đã mã hóa hay mật khẩu khách).
// - Kiểm tra quyền Admin (custom claim admin === true, ADMIN_UIDS, hoặc Gmail Admin đã xác minh).
// - Ở chế độ localProvider fallback (chưa bật Firebase Email/Password), cho phép kiểm thử qua phiên cục bộ với cảnh báo rõ ràng.
// - Tự động đăng xuất sau 20 phút không thao tác chuột/phím/chạm.
// - Quản lý vòng đời Active -> Suspended -> Trash (đếm ngược 30 ngày) & Dọn rác có kiểm soát qua Worker chuẩn hóa.

import { isAdminIdentity, isCleanupWorkerConfigured, SECURITY_CONFIG } from '../../config/security.js'
import { escapeHtml } from '../../core/dom.js'
import { formatBytes } from '../../core/guard.js'
import { defaultStorage } from '../../storage/storage.js'
import { buildPublicAlbumUrl, DEFAULT_SITE_CONFIG, formatVnd, normalizePlans } from '../legal/legal.js'

const LOCAL_SESSION_KEY = 'skn_active_session_v1'
const MODE_LABELS = {
  editorial: 'Tạp chí',
  grids: 'Lưới ảnh',
  proofs: 'Bản in thử',
  spreads: 'Trang đôi',
  letters: 'Thư tay',
  circle: 'Vòng kết nối',
  studio: 'Studio',
  themes: 'Giao diện',
}

function toMillis(val) {
  if (!val) return 0
  if (typeof val === 'number') return val
  if (typeof val?.toMillis === 'function') return val.toMillis()
  const parsed = Date.parse(val)
  return Number.isFinite(parsed) ? parsed : 0
}

function formatDateVi(val) {
  const ms = toMillis(val)
  if (!ms) return '—'
  const d = new Date(ms)
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const yyyy = d.getFullYear()
  return `${dd}/${mm}/${yyyy}`
}

function getTrashCountdown(item, now = Date.now()) {
  const deletedMs = toMillis(item?.deletedAt)
  if (!deletedMs) return { expired: false, daysLeft: SECURITY_CONFIG.trashRetentionDays, label: 'Đang đếm ngược' }
  const retentionMs = SECURITY_CONFIG.trashRetentionDays * 24 * 60 * 60 * 1000
  const remainMs = deletedMs + retentionMs - now
  if (remainMs <= 0) {
    return { expired: true, daysLeft: 0, label: 'Đã quá hạn 30 ngày' }
  }
  const daysLeft = Math.ceil(remainMs / (24 * 60 * 60 * 1000))
  return { expired: false, daysLeft, label: `Còn ${daysLeft} ngày` }
}

function statusBadgeHtml(status) {
  if (status === 'suspended') {
    return '<span class="ad-badge is-suspended">Tạm khóa / Hết hạn</span>'
  }
  if (status === 'trash') {
    return '<span class="ad-badge is-trash">Thùng rác</span>'
  }
  return '<span class="ad-badge is-active">Hoạt động</span>'
}

function createAdminController() {
  const root = document.getElementById('admin-root')
  let session = null
  let isDemoMode = false
  let quotas = []
  let pages = []
  let siteConfig = { ...DEFAULT_SITE_CONFIG }
  let activeTab = 'accounts'
  let searchQuery = ''
  let pageFilter = 'all'
  let editingBillingId = null
  let notice = { text: '', kind: 'info' }
  let lastActivityAt = Date.now()
  let idleIntervalId = null
  let signedOutDueToIdle = false

  function resetIdleTimer() {
    lastActivityAt = Date.now()
  }

  function startIdleWatcher() {
    if (idleIntervalId) clearInterval(idleIntervalId)
    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart']
    events.forEach((evt) => document.addEventListener(evt, resetIdleTimer, { passive: true }))
    idleIntervalId = setInterval(() => {
      if (!session && !isDemoMode) return
      const elapsed = Date.now() - lastActivityAt
      const remainMs = Math.max(0, SECURITY_CONFIG.adminSessionTimeoutMs - elapsed)
      const timerEl = root.querySelector('[data-idle-timer]')
      if (timerEl) {
        const min = Math.floor(remainMs / 60000)
        const sec = Math.floor((remainMs % 60000) / 1000)
        timerEl.textContent = `Tự đăng xuất: ${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
      }
      if (elapsed >= SECURITY_CONFIG.adminSessionTimeoutMs) {
        handleLogout(true)
      }
    }, 1000)
  }

  async function handleLogout(isIdle = false) {
    try {
      await defaultStorage.auth.signOut()
    } catch {
      // Ignore if offline/local
    }
    await defaultStorage.setMeta(LOCAL_SESSION_KEY, null)
    defaultStorage.setCloudSession?.({ enabled: false, uid: null })
    session = null
    isDemoMode = false
    signedOutDueToIdle = Boolean(isIdle)
    if (idleIntervalId) clearInterval(idleIntervalId)
    renderGate(
      isIdle
        ? 'Phiên quản trị đã tự động đăng xuất sau 20 phút không thao tác để bảo mật hệ thống.'
        : 'Bạn đã đăng xuất khỏi bảng quản trị.',
    )
  }

  async function loadQuotas() {
    quotas = await defaultStorage.admin.listQuotas()

    // Đồng bộ mọi tài khoản cục bộ đã đăng ký ở trang đăng nhập (skn_local_accounts_v1)
    const localAccounts = await defaultStorage.getMeta('skn_local_accounts_v1', [])
    if (Array.isArray(localAccounts) && localAccounts.length) {
      const existingKeys = new Set(quotas.map((q) => q.username || q.uid))
      for (const acc of localAccounts) {
        if (!acc?.username) continue
        if (!existingKeys.has(acc.username)) {
          await defaultStorage.admin.ensureQuota({
            uid: acc.memberId || acc.id || `local_${acc.username}`,
            username: acc.username,
            email: acc.linkedGmail || '',
          })
        }
      }
      quotas = await defaultStorage.admin.listQuotas()
    }

    // Ở chế độ kiểm thử cục bộ khi chưa có dữ liệu trên trình duyệt -> tạo dữ liệu mẫu cục bộ để thao tác thử đầy đủ tính năng
    if (isDemoMode && quotas.length === 0) {
      const now = Date.now()
      const dayMs = 24 * 60 * 60 * 1000
      const samples = [
        {
          uid: 'member-a',
          username: 'an_demo',
          email: 'an.demo@gmail.com',
          storageUsedBytes: 14_680_064, // ~14 MB
          storageLimitBytes: 52_428_800,
          dailyUploadCount: 6,
          dailyUploadLimit: 20,
          trafficViews: 148,
          allowedModes: [...SECURITY_CONFIG.manageableModes],
          status: 'active',
          deletedAt: null,
          createdAt: now - 45 * dayMs,
          lastActiveAt: now - 2 * 60 * 60 * 1000,
        },
        {
          uid: 'member-b',
          username: 'binh_family',
          email: 'binh.family@gmail.com',
          storageUsedBytes: 36_175_872, // ~34.5 MB
          storageLimitBytes: 104_857_600, // 100 MB
          dailyUploadCount: 11,
          dailyUploadLimit: 20,
          trafficViews: 94,
          allowedModes: SECURITY_CONFIG.manageableModes.filter((m) => m !== 'proofs'),
          status: 'active',
          deletedAt: null,
          createdAt: now - 30 * dayMs,
          lastActiveAt: now - 1 * dayMs,
        },
        {
          uid: 'member-c',
          username: 'chi_archive',
          email: 'chi.archive@gmail.com',
          storageUsedBytes: 51_380_224, // ~49 MB
          storageLimitBytes: 52_428_800,
          dailyUploadCount: 20,
          dailyUploadLimit: 20,
          trafficViews: 23,
          allowedModes: ['editorial', 'grids', 'letters'],
          status: 'suspended',
          deletedAt: null,
          createdAt: now - 90 * dayMs,
          lastActiveAt: now - 18 * dayMs,
        },
        {
          uid: 'member-trash-demo',
          username: 'spam_trial_01',
          email: '',
          storageUsedBytes: 8_388_608, // 8 MB
          storageLimitBytes: 52_428_800,
          dailyUploadCount: 0,
          dailyUploadLimit: 20,
          trafficViews: 2,
          allowedModes: [],
          status: 'trash',
          deletedAt: now - 35 * dayMs, // quá hạn 30 ngày để kiểm thử dọn dẹp
          createdAt: now - 70 * dayMs,
          lastActiveAt: now - 35 * dayMs,
        },
      ]
      for (const s of samples) {
        await defaultStorage.admin.updateQuota(s.uid, s, { asAdmin: true })
      }
      quotas = await defaultStorage.admin.listQuotas()
    }

    quotas.sort((a, b) => toMillis(b.lastActiveAt || b.updatedAt) - toMillis(a.lastActiveAt || a.updatedAt))

    try {
      const loadedCfg = await defaultStorage.siteConfig.getPublicConfig()
      if (loadedCfg && typeof loadedCfg === 'object') {
        siteConfig = { ...DEFAULT_SITE_CONFIG, ...loadedCfg }
      }
    } catch {
      // Giữ cấu hình mặc định
    }

    try {
      pages = await defaultStorage.publicPages.listAllPages()
      if (isDemoMode && pages.length === 0) {
        pages = [
          {
            id: 'da-lat-demo',
            title: 'Chuyến đi Đà Lạt mùa sương',
            ownerId: 'member-a',
            ownerDisplay: 'an_demo',
            category: 'couple',
            shareMode: 'linked',
            isPaid: true,
            planName: siteConfig.defaultPlanName,
            priceVnd: siteConfig.defaultPriceVnd,
            paidAt: Date.now() - 3 * 24 * 60 * 60 * 1000,
          },
          {
            id: 'com-nha-demo',
            title: 'Mâm cơm gia đình cuối tuần',
            ownerId: 'member-b',
            ownerDisplay: 'binh_family',
            category: 'family',
            shareMode: 'linked',
            isPaid: false,
            planName: siteConfig.defaultPlanName,
            priceVnd: siteConfig.defaultPriceVnd,
            paidAt: null,
          },
        ]
      }
    } catch (err) {
      pages = []
      if (!isDemoMode) {
        notice = {
          text: err?.message || 'Không thể tải danh sách trang từ Cloud Firestore. Kiểm tra quyền Admin.',
          kind: 'error',
        }
      }
    }
  }

  function computeSummary() {
    const totalAccounts = quotas.length
    let totalStorage = 0
    let totalTraffic = 0
    let suspendedOrTrash = 0
    let expiredTrash = 0
    const now = Date.now()
    for (const q of quotas) {
      totalStorage += Number(q.storageUsedBytes || 0)
      totalTraffic += Number(q.trafficViews || 0)
      if (q.status === 'suspended' || q.status === 'trash') suspendedOrTrash += 1
      if (q.status === 'trash' && getTrashCountdown(q, now).expired) expiredTrash += 1
    }
    return { totalAccounts, totalStorage, totalTraffic, suspendedOrTrash, expiredTrash }
  }

  function renderGate(message = '') {
    root.innerHTML = `<div class="ad-gate">
      <div class="ad-gate-card">
        <img src="./mark.svg" alt="Sổ Kỷ Niệm" />
        <h1>Quản trị Zero-Knowledge</h1>
        <p>${escapeHtml(
          message ||
            'Khu vực dành riêng cho Admin hệ thống để giám sát dung lượng, bật/tắt mode từ xa và dọn rác có kiểm soát sau 30 ngày.',
        )}</p>
        ${
          signedOutDueToIdle
            ? '<div class="ad-notice">Vì lý do an toàn, hệ thống tự động khóa phiên sau 20 phút không thao tác.</div>'
            : ''
        }
        <div class="ad-gate-actions">
          <button type="button" class="ad-btn ad-btn-primary" data-gate-google>Đăng nhập bằng Google Admin</button>
          <button type="button" class="ad-btn" data-gate-demo>Vào chế độ kiểm thử cục bộ (localProvider)</button>
          <a href="./index.html" class="ad-btn">← Quay lại Sổ Kỷ Niệm</a>
        </div>
      </div>
    </div>`
  }

  function renderAccountsTable(list) {
    if (!list.length) {
      return '<div class="ad-empty">Không tìm thấy tài khoản nào khớp bộ lọc.</div>'
    }
    const rows = list
      .map((q) => {
        const used = Number(q.storageUsedBytes || 0)
        const limit = Number(q.storageLimitBytes) || SECURITY_CONFIG.quotas.defaultStorageLimitBytes
        const limitMb = Math.round(limit / (1024 * 1024))
        const pct = Math.min(100, limit > 0 ? Math.round((used / limit) * 100) : 0)
        const allowed = new Set(Array.isArray(q.allowedModes) ? q.allowedModes : SECURITY_CONFIG.manageableModes)
        const modeChips = SECURITY_CONFIG.manageableModes
          .map((mode) => {
            const on = allowed.has(mode)
            return `<label class="ad-mode-chip${on ? ' is-on' : ''}">
              <input type="checkbox" data-toggle-mode="${escapeHtml(mode)}" data-uid="${escapeHtml(q.uid)}" ${on ? 'checked' : ''} />
              <span>${on ? '●' : '○'} ${escapeHtml(MODE_LABELS[mode] || mode)}</span>
            </label>`
          })
          .join('')

        const status = q.status || 'active'
        const actionButtons =
          status === 'active'
            ? `<button type="button" class="ad-btn ad-btn-sm" data-action="suspend" data-uid="${escapeHtml(q.uid)}">Tạm khóa</button>
               <button type="button" class="ad-btn ad-btn-sm ad-btn-danger" data-action="trash" data-uid="${escapeHtml(q.uid)}">Chuyển Thùng rác</button>`
            : status === 'suspended'
              ? `<button type="button" class="ad-btn ad-btn-sm ad-btn-primary" data-action="restore" data-uid="${escapeHtml(q.uid)}">Mở khóa</button>
                 <button type="button" class="ad-btn ad-btn-sm ad-btn-danger" data-action="trash" data-uid="${escapeHtml(q.uid)}">Chuyển Thùng rác</button>`
              : `<button type="button" class="ad-btn ad-btn-sm ad-btn-primary" data-action="restore" data-uid="${escapeHtml(q.uid)}">Khôi phục</button>`

        return `<tr>
          <td class="ad-user-cell">
            <strong>${escapeHtml(q.username || q.uid)}</strong>
            <small>${escapeHtml(q.email || 'Chưa liên kết Gmail')}</small>
            <small>UID: ${escapeHtml(q.uid)}</small>
          </td>
          <td>
            <div><strong>${escapeHtml(formatBytes(used))}</strong> / ${escapeHtml(formatBytes(limit))} (${pct}%)</div>
            <div class="ad-meter"><i style="width:${pct}%"></i></div>
            <div class="ad-quota-edit">
              <input type="number" min="10" max="10240" step="10" value="${limitMb}" aria-label="Hạn mức MB cho ${escapeHtml(q.username || q.uid)}" data-limit-input="${escapeHtml(q.uid)}" />
              <span style="font-size:0.75rem;color:var(--ad-muted)">MB</span>
              <button type="button" class="ad-btn ad-btn-sm" data-save-limit="${escapeHtml(q.uid)}">Lưu</button>
            </div>
          </td>
          <td>
            <div><strong>${Number(q.trafficViews || 0).toLocaleString('vi-VN')}</strong> lượt</div>
            <small style="color:var(--ad-muted)">Hôm nay: ${Number(q.dailyUploadCount || 0)}/${Number(q.dailyUploadLimit || 20)} upload</small>
          </td>
          <td>
            ${statusBadgeHtml(status)}
            <div style="font-size:0.74rem;color:var(--ad-muted);margin-top:0.3rem">
              Tạo: ${escapeHtml(formatDateVi(q.createdAt))}<br/>
              Hoạt động: ${escapeHtml(formatDateVi(q.lastActiveAt || q.updatedAt))}
            </div>
          </td>
          <td><div class="ad-modes-grid">${modeChips}</div></td>
          <td><div class="ad-actions-col">${actionButtons}</div></td>
        </tr>`
      })
      .join('')

    return `<div class="ad-table-wrap">
      <table class="ad-table">
        <thead>
          <tr>
            <th>Tài khoản / Gmail</th>
            <th>Dung lượng / Hạn mức</th>
            <th>Lưu lượng (Traffic)</th>
            <th>Trạng thái &amp; Ngày</th>
            <th>Bật / Tắt Mode từ xa</th>
            <th>Vòng đời</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`
  }

  function renderTrashTable() {
    const now = Date.now()
    const trashList = quotas.filter((q) => q.status === 'trash')
    const expiredCount = trashList.filter((q) => getTrashCountdown(q, now).expired).length
    if (!trashList.length) {
      return '<div class="ad-empty">Thùng rác hiện đang trống. Mọi tài khoản đưa vào đây sẽ được lưu giữ an toàn 30 ngày trước khi dọn dẹp.</div>'
    }
    const rows = trashList
      .map((q) => {
        const cd = getTrashCountdown(q, now)
        const srcLabel =
          q.deletionSource === 'user_request'
            ? '<span class="ad-badge is-suspended">Người dùng tự yêu cầu</span>'
            : '<span class="ad-badge is-active" style="background:rgba(148,163,184,0.16);color:#cbd5e1">Admin chuyển vào</span>'
        return `<tr>
          <td class="ad-user-cell">
            <strong>${escapeHtml(q.username || q.uid)}</strong>
            <small>${escapeHtml(q.email || 'Chưa liên kết Gmail')}</small>
          </td>
          <td>${srcLabel}</td>
          <td>${escapeHtml(formatBytes(q.storageUsedBytes || 0))}</td>
          <td>${escapeHtml(formatDateVi(q.deletedAt))}</td>
          <td>
            <span class="ad-badge ${cd.expired ? 'is-trash' : 'is-suspended'}">${escapeHtml(cd.label)}</span>
          </td>
          <td>
            <div class="ad-actions-col">
              <button type="button" class="ad-btn ad-btn-sm ad-btn-primary" data-action="restore" data-uid="${escapeHtml(q.uid)}">Khôi phục</button>
              <button type="button" class="ad-btn ad-btn-sm ad-btn-danger" data-run-cleanup ${cd.expired ? '' : 'disabled title="Chỉ dọn được sau 30 ngày"'}>Xóa vĩnh viễn</button>
            </div>
          </td>
        </tr>`
      })
      .join('')

    return `<div class="ad-card-head">
        <div>
          <h2>Mục chờ xóa 30 ngày (${trashList.length}) — Đã quá hạn: ${expiredCount}</h2>
          <p>${
            isCleanupWorkerConfigured()
              ? 'Đã gắn Worker dọn dẹp tự động. Chỉ các mục quá hạn 30 ngày mới được gửi lệnh dọn vĩnh viễn.'
              : 'Đang khóa xóa cứng trên Cloud Firestore (allow delete: if false). Khi bấm xác nhận dọn rác ở chế độ localProvider, hệ thống chỉ dọn các mục cục bộ đã quá hạn 30 ngày.'
          }</p>
        </div>
        <button type="button" class="ad-btn ad-btn-danger" data-run-cleanup ${expiredCount === 0 ? 'disabled' : ''}>
          Xác nhận dọn dẹp (${expiredCount} mục quá hạn)
        </button>
      </div>
      <div class="ad-table-wrap">
        <table class="ad-table">
          <thead>
            <tr>
              <th>Tài khoản</th>
              <th>Nguồn yêu cầu</th>
              <th>Dung lượng chiếm dụng</th>
              <th>Ngày vào thùng rác</th>
              <th>Đếm ngược 30 ngày</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`
  }

  function renderPagesTable(list) {
    const header = `<div class="ad-card-head">
        <div>
          <h2>Quản lý Trang kỷ niệm &amp; Mở khóa Thanh toán</h2>
          <p>Chỉ tài khoản Admin mới có quyền bật/tắt trạng thái <code>isPaid</code> trong Firestore. Trang ở chế độ Dùng thử không thể xem công khai qua Link/QR.</p>
        </div>
        <div class="ad-page-filters" role="group" aria-label="Lọc theo trạng thái thanh toán">
          <button type="button" class="ad-btn ad-btn-sm${pageFilter === 'all' ? ' ad-btn-primary' : ''}" data-page-filter="all">Tất cả (${pages.length})</button>
          <button type="button" class="ad-btn ad-btn-sm${pageFilter === 'unpaid' ? ' ad-btn-primary' : ''}" data-page-filter="unpaid">Dùng thử (${pages.filter((x) => x.isPaid !== true).length})</button>
          <button type="button" class="ad-btn ad-btn-sm${pageFilter === 'paid' ? ' ad-btn-primary' : ''}" data-page-filter="paid">Đã mở khóa (${pages.filter((x) => x.isPaid === true).length})</button>
        </div>
      </div>`
    if (!list.length) {
      return `${header}<div class="ad-empty">Chưa có trang kỷ niệm nào khớp bộ lọc (các trang thuộc ngăn Bản thân luôn giữ riêng tư và không hiển thị ở đây).</div>`
    }
    const rows = list
      .map((p) => {
        const paid = p.isPaid === true
        const shareUrl = buildPublicAlbumUrl(p.id)
        const plan = p.planName || siteConfig.defaultPlanName || DEFAULT_SITE_CONFIG.defaultPlanName
        const amount = Number(p.priceVnd ?? siteConfig.defaultPriceVnd ?? 0)
        return `<tr>
          <td class="ad-user-cell">
            <strong>${escapeHtml(p.title || p.id)}</strong>
            <small>ID: <code>${escapeHtml(p.id)}</code></small>
            ${
              paid
                ? p.shareMode === 'private'
                  ? `<small style="color:#fcd34d">Đã mở khóa nhưng chủ trang đang để Chỉ mình tôi xem.</small>`
                  : `<small><a href="./?id=${encodeURIComponent(p.id)}" target="_blank" rel="noopener" class="ad-link">Mở trang công khai ↗</a> (${escapeHtml(shareUrl)})</small>`
                : '<small>Chưa mở chia sẻ công khai</small>'
            }
          </td>
          <td>
            <div><strong>${escapeHtml(p.ownerDisplay || p.ownerId || '—')}</strong></div>
            <small style="color:var(--ad-muted)">Ngăn: ${escapeHtml(p.category || '—')}</small>
          </td>
          <td>
            <div class="ad-plan-summary">
              <strong>${escapeHtml(plan)}</strong>
              <small>${escapeHtml(formatVnd(amount))}</small>
              <button type="button" class="ad-btn ad-btn-sm" data-open-billing="${escapeHtml(p.id)}">Sửa gói</button>
            </div>
          </td>
          <td>
            ${
              paid
                ? `<span class="ad-badge is-active">Đã mở khóa</span>
                   <div style="font-size:0.74rem;color:var(--ad-muted);margin-top:0.3rem">Kích hoạt: ${escapeHtml(formatDateVi(p.paidAt))}</div>`
                : `<span class="ad-badge is-suspended">Dùng thử</span>`
            }
          </td>
          <td>
            <div class="ad-actions-col">
              ${
                paid
                  ? `<button type="button" class="ad-btn ad-btn-sm ad-btn-danger" data-toggle-paid="${escapeHtml(p.id)}" data-next-paid="0">Khóa lại</button>`
                  : `<button type="button" class="ad-btn ad-btn-sm ad-btn-primary" data-toggle-paid="${escapeHtml(p.id)}" data-next-paid="1">Mở khóa</button>`
              }
            </div>
          </td>
        </tr>`
      })
      .join('')

    return `${header}
      <div class="ad-table-wrap">
        <table class="ad-table">
          <thead>
            <tr>
              <th>Trang kỷ niệm / Đường dẫn</th>
              <th>Chủ sở hữu</th>
              <th>Gói &amp; Số tiền</th>
              <th>Trạng thái thanh toán</th>
              <th>Thao tác 1 chạm</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`
  }

  function renderSettingsForm() {
    const cfg = siteConfig
    return `<div class="ad-card-head">
        <div>
          <h2>Cấu hình Thông tin Pháp lý, Liên hệ &amp; Thanh toán</h2>
          <p>Chỉnh sửa trực tiếp tại đây không cần đụng tới mã nguồn. Thông tin này tự động hiển thị trên Footer pháp lý, Modal liên hệ và Hướng dẫn thanh toán cho khách hàng.</p>
        </div>
      </div>
      <form class="ad-settings-form" data-site-config-form>
        <div class="ad-settings-section">
          <h3>Thông tin chủ sở hữu &amp; Pháp lý</h3>
          <div class="ad-form-grid">
            <label class="ad-field">
              <span>Tên chủ sở hữu / Hộ kinh doanh</span>
              <input type="text" name="ownerName" maxlength="120" value="${escapeHtml(cfg.ownerName || '')}" placeholder="Ví dụ: Hộ KD Sổ Kỷ Niệm" />
            </label>
            <label class="ad-field">
              <span>Mã số thuế (MST)</span>
              <input type="text" name="taxCode" maxlength="60" value="${escapeHtml(cfg.taxCode || 'Đang cập nhật')}" placeholder="Đang cập nhật" />
            </label>
            <label class="ad-field">
              <span>Email hỗ trợ (để trống nếu chưa điền)</span>
              <input type="email" name="supportEmail" maxlength="120" value="${escapeHtml(cfg.supportEmail || '')}" placeholder="hotro@luukyniem.com" />
            </label>
            <label class="ad-field">
              <span>Zalo / Số điện thoại</span>
              <input type="text" name="supportPhone" maxlength="60" value="${escapeHtml(cfg.supportPhone || '')}" placeholder="09xx xxx xxx" />
            </label>
            <label class="ad-field is-full">
              <span>Địa chỉ liên hệ</span>
              <input type="text" name="address" maxlength="240" value="${escapeHtml(cfg.address || '')}" placeholder="Số nhà, đường, phường/xã, tỉnh/thành" />
            </label>
          </div>
        </div>

        <div class="ad-settings-section">
          <h3>Chế độ thu phí &amp; 3 Gói dịch vụ (Tiêu chuẩn — Nâng cao — VIP)</h3>
          <label class="ad-toggle-row">
            <input type="checkbox" name="billingEnabled" value="1" ${cfg.billingEnabled === true ? 'checked' : ''} />
            <span>
              <strong>Bật thu phí mở khóa Link &amp; Mã QR công khai</strong>
              <small>${
                cfg.billingEnabled === true
                  ? 'Đang BẬT thu phí: trang chưa mở khóa (isPaid: false) sẽ hiện hướng dẫn thanh toán.'
                  : 'Đang TẮT thu phí (giai đoạn ra mắt): mọi người dùng được trải nghiệm 100% đặc quyền VIP & mã QR miễn phí.'
              }</small>
            </span>
          </label>
          <label class="ad-field" style="margin-top:0.85rem">
            <span>Thông báo trải nghiệm hiển thị trong modal Nâng cấp gói</span>
            <input type="text" name="activePlanNotice" maxlength="200" value="${escapeHtml(cfg.activePlanNotice || DEFAULT_SITE_CONFIG.activePlanNotice)}" />
          </label>
          <div class="ad-plans-editor">
            ${normalizePlans(cfg.plans)
              .slice(0, 3)
              .map(
                (pl, idx) => `<div class="ad-plan-editor-card">
                  <h4>Gói ${idx + 1}: ${escapeHtml(pl.name)}</h4>
                  <input type="hidden" name="plan_${idx}_id" value="${escapeHtml(pl.id)}" />
                  <label class="ad-field">
                    <span>Tên gói</span>
                    <input type="text" name="plan_${idx}_name" maxlength="60" value="${escapeHtml(pl.name)}" />
                  </label>
                  <label class="ad-field">
                    <span>Giá (VNĐ)</span>
                    <input type="number" name="plan_${idx}_priceVnd" min="0" step="1000" value="${Number(pl.priceVnd || 0)}" />
                  </label>
                  <label class="ad-field">
                    <span>Nhãn nổi bật (badge)</span>
                    <input type="text" name="plan_${idx}_badge" maxlength="40" value="${escapeHtml(pl.badge || '')}" />
                  </label>
                  <label class="ad-field">
                    <span>Mô tả ngắn</span>
                    <input type="text" name="plan_${idx}_desc" maxlength="180" value="${escapeHtml(pl.desc || '')}" />
                  </label>
                  <label class="ad-field">
                    <span>Quyền lợi (mỗi dòng 1 mục)</span>
                    <textarea name="plan_${idx}_features" rows="4">${escapeHtml((pl.features || []).join('\n'))}</textarea>
                  </label>
                </div>`,
              )
              .join('')}
          </div>
        </div>

        <div class="ad-settings-section">
          <h3>Cấu hình Gói mở khóa &amp; Chuyển khoản</h3>
          <div class="ad-form-grid">
            <label class="ad-field">
              <span>Tên gói mặc định</span>
              <input type="text" name="defaultPlanName" maxlength="80" value="${escapeHtml(cfg.defaultPlanName || '')}" placeholder="Gói Mở Khóa Trang Kỷ Niệm" />
            </label>
            <label class="ad-field">
              <span>Giá gói mặc định (VNĐ)</span>
              <input type="number" name="defaultPriceVnd" min="0" step="1000" value="${Number(cfg.defaultPriceVnd || 0)}" placeholder="99000" />
            </label>
            <label class="ad-field">
              <span>Tên ngân hàng</span>
              <input type="text" name="bankName" maxlength="80" value="${escapeHtml(cfg.bankName || '')}" placeholder="Ví dụ: Vietcombank / MB Bank" />
            </label>
            <label class="ad-field">
              <span>Số tài khoản</span>
              <input type="text" name="bankAccountNumber" maxlength="60" value="${escapeHtml(cfg.bankAccountNumber || '')}" placeholder="Số tài khoản nhận tiền" />
            </label>
            <label class="ad-field">
              <span>Chủ tài khoản</span>
              <input type="text" name="bankAccountHolder" maxlength="120" value="${escapeHtml(cfg.bankAccountHolder || '')}" placeholder="NGUYEN VAN A" />
            </label>
            <label class="ad-field">
              <span>Tiền tố nội dung chuyển khoản</span>
              <input type="text" name="bankTransferPrefix" maxlength="24" value="${escapeHtml(cfg.bankTransferPrefix || 'SKN')}" placeholder="SKN" />
            </label>
            <label class="ad-field is-full">
              <span>URL ảnh QR chuyển khoản (tùy chọn — ưu tiên ảnh trên media.luukyniem.com hoặc VietQR)</span>
              <input type="url" name="bankQrUrl" maxlength="512" value="${escapeHtml(cfg.bankQrUrl || '')}" placeholder="https://media.luukyniem.com/qr-bank.png" />
            </label>
            <label class="ad-field is-full">
              <span>Chuỗi tạo QR tự động (tùy chọn — dùng nếu không có URL ảnh QR ở trên)</span>
              <input type="text" name="bankQrPayload" maxlength="200" value="${escapeHtml(cfg.bankQrPayload || '')}" placeholder="Ví dụ chuỗi VietQR hoặc nội dung chuyển khoản" />
            </label>
          </div>
        </div>

        ${
          !String(cfg.bankQrUrl || '').trim() && !String(cfg.bankQrPayload || '').trim()
            ? '<div class="ad-notice" style="margin:0 1.25rem">Chưa cấu hình ảnh QR (<code>bankQrUrl</code>) hoặc chuỗi QR (<code>bankQrPayload</code>). Khách vẫn thấy số tài khoản ngân hàng nhưng sẽ chưa thấy hình mã QR thanh toán cho tới khi bạn điền 1 trong 2 ô trên.</div>'
            : ''
        }

        <div class="ad-settings-actions">
          <button type="submit" class="ad-btn ad-btn-primary">Lưu cấu hình Pháp lý &amp; Thanh toán</button>
        </div>
      </form>`
  }

  function renderDashboard() {
    const sum = computeSummary()
    const query = searchQuery.trim().toLowerCase()
    const filtered = quotas.filter((q) => {
      if (!query) return true
      return (
        String(q.username || '').toLowerCase().includes(query) ||
        String(q.email || '').toLowerCase().includes(query) ||
        String(q.uid || '').toLowerCase().includes(query)
      )
    })
    const filteredPages = pages.filter((p) => {
      if (pageFilter === 'paid' && p.isPaid !== true) return false
      if (pageFilter === 'unpaid' && p.isPaid === true) return false
      if (!query) return true
      return (
        String(p.title || '').toLowerCase().includes(query) ||
        String(p.id || '').toLowerCase().includes(query) ||
        String(p.ownerDisplay || p.ownerId || '').toLowerCase().includes(query)
      )
    })

    const activeEmail = session?.email || session?.linkedGmail || (isDemoMode ? 'Chế độ kiểm thử cục bộ' : 'Admin')

    root.innerHTML = `<header class="ad-header">
        <a href="./index.html" class="ad-brand">
          <img src="./mark.svg" alt="" />
          <div class="ad-brand-text">
            <h1>Sổ Kỷ Niệm · Admin</h1>
            <p>Zero-Knowledge · ${escapeHtml(activeEmail)}</p>
          </div>
        </a>
        <div class="ad-header-actions">
          <span class="ad-session-timer" data-idle-timer>Tự đăng xuất: 20:00</span>
          <a href="./index.html" class="ad-btn">← Về Sổ Kỷ Niệm</a>
          <button type="button" class="ad-btn" data-refresh>Làm mới</button>
          <button type="button" class="ad-btn ad-btn-danger" data-logout>Đăng xuất</button>
        </div>
      </header>
      <main class="ad-main">
        ${
          isDemoMode
            ? '<div class="ad-notice">Bạn đang xem Admin Dashboard trên dữ liệu dự phòng <strong>localProvider</strong>. Khi đăng nhập Google Admin (claim <code>admin: true</code> hoặc Gmail đã xác minh trong <code>config/security.js</code>), trang sẽ đọc/ghi trực tiếp nhánh <code>admin_quotas</code> trên Cloud Firestore.</div>'
            : ''
        }
        ${
          notice.text
            ? `<div class="ad-notice ${notice.kind === 'success' ? 'is-success' : notice.kind === 'error' ? 'is-error' : 'is-info'}" role="status">${escapeHtml(notice.text)}</div>`
            : ''
        }
        <section class="ad-kpi-grid" aria-label="Thống kê tổng quan">
          <article class="ad-kpi-card">
            <span class="ad-kpi-label">Tổng số tài khoản</span>
            <strong class="ad-kpi-value">${sum.totalAccounts.toLocaleString('vi-VN')}</strong>
            <span class="ad-kpi-sub">Chỉ hiển thị siêu dữ liệu vận hành</span>
          </article>
          <article class="ad-kpi-card">
            <span class="ad-kpi-label">Tổng dung lượng đã dùng</span>
            <strong class="ad-kpi-value">${escapeHtml(formatBytes(sum.totalStorage))}</strong>
            <span class="ad-kpi-sub">Mặc định tài khoản mới: 50 MB / 20 upload/ngày</span>
          </article>
          <article class="ad-kpi-card">
            <span class="ad-kpi-label">Tổng lưu lượng truy cập</span>
            <strong class="ad-kpi-value">${sum.totalTraffic.toLocaleString('vi-VN')}</strong>
            <span class="ad-kpi-sub">Tổng lượt xem &amp; tải trang</span>
          </article>
          <article class="ad-kpi-card">
            <span class="ad-kpi-label">Tạm khóa / Chờ dọn rác</span>
            <strong class="ad-kpi-value">${sum.suspendedOrTrash}</strong>
            <span class="ad-kpi-sub">${sum.expiredTrash} mục đã quá hạn 30 ngày</span>
          </article>
        </section>

        <div class="ad-toolbar">
          <div class="ad-tabs" role="tablist" aria-label="Chuyển mục quản trị">
            <button type="button" class="ad-tab" role="tab" data-tab="accounts" aria-selected="${activeTab === 'accounts'}">
              Tài khoản (${quotas.length})
            </button>
            <button type="button" class="ad-tab" role="tab" data-tab="pages" aria-selected="${activeTab === 'pages'}">
              Trang &amp; Thanh toán (${pages.length})
            </button>
            <button type="button" class="ad-tab" role="tab" data-tab="settings" aria-selected="${activeTab === 'settings'}">
              Pháp lý &amp; Thanh toán
            </button>
            <button type="button" class="ad-tab" role="tab" data-tab="trash" aria-selected="${activeTab === 'trash'}">
              Thùng rác (${quotas.filter((q) => q.status === 'trash').length})
            </button>
          </div>
          ${
            activeTab === 'accounts' || activeTab === 'pages'
              ? `<input type="search" class="ad-search" data-search placeholder="${
                  activeTab === 'pages' ? 'Tìm tiêu đề, ID trang hoặc chủ sở hữu…' : 'Tìm username, Gmail hoặc UID…'
                }" value="${escapeHtml(searchQuery)}" />`
              : ''
          }
        </div>

        <section class="ad-card">
          ${
            activeTab === 'accounts'
              ? `<div class="ad-card-head">
                   <div>
                     <h2>Quản lý tài khoản &amp; Mode từ xa</h2>
                     <p>Admin tuyệt đối không đọc được nội dung riêng tư đã mã hóa AES-GCM và không biết mật khẩu khách hàng. Khi tắt mode của tài khoản nào, lần mở trang tiếp theo mode đó sẽ tự ẩn.</p>
                   </div>
                 </div>${renderAccountsTable(filtered)}`
              : activeTab === 'pages'
                ? renderPagesTable(filteredPages)
                : activeTab === 'settings'
                  ? renderSettingsForm()
                  : renderTrashTable()
          }
        </section>
      </main>
      ${renderBillingModal()}`
  }

  function renderBillingModal() {
    if (!editingBillingId) return ''
    const p = pages.find((x) => x.id === editingBillingId)
    if (!p) return ''
    const plan = p.planName || siteConfig.defaultPlanName || DEFAULT_SITE_CONFIG.defaultPlanName
    const amount = Number(p.priceVnd ?? siteConfig.defaultPriceVnd ?? 0)
    return `<div class="ad-modal-backdrop" data-close-billing-backdrop role="dialog" aria-modal="true" aria-label="Sửa gói và số tiền">
      <form class="ad-modal-card" data-billing-form="${escapeHtml(p.id)}">
        <div class="ad-modal-head">
          <div>
            <h3>Chỉnh sửa gói trang kỷ niệm</h3>
            <p>${escapeHtml(p.title || p.id)} · ID: <code>${escapeHtml(p.id)}</code></p>
          </div>
          <button type="button" class="ad-btn ad-btn-sm" data-close-billing aria-label="Đóng">Đóng ×</button>
        </div>
        <div class="ad-modal-body">
          <label class="ad-field">
            <span>Tên gói dịch vụ</span>
            <input type="text" name="planName" maxlength="80" required value="${escapeHtml(plan)}" placeholder="Gói Mở Khóa Trang Kỷ Niệm" />
          </label>
          <label class="ad-field">
            <span>Số tiền (VNĐ)</span>
            <input type="number" name="priceVnd" min="0" step="1000" value="${amount}" />
          </label>
        </div>
        <div class="ad-modal-actions">
          <button type="button" class="ad-btn" data-close-billing>Hủy</button>
          <button type="submit" class="ad-btn ad-btn-primary">Lưu gói</button>
        </div>
      </form>
    </div>`
  }

  async function enterDashboard({ demo = false } = {}) {
    isDemoMode = demo
    signedOutDueToIdle = false
    resetIdleTimer()
    await loadQuotas()
    renderDashboard()
    startIdleWatcher()
  }

  async function handleGoogleAdminLogin() {
    try {
      const user = await defaultStorage.auth.signInWithGoogle()
      const tokenRes = typeof user.getIdTokenResult === 'function' ? await user.getIdTokenResult() : null
      const identity = {
        uid: user.uid,
        email: user.email,
        gmailVerified: Boolean(user.emailVerified),
        customClaims: tokenRes?.claims || {},
      }
      if (!isAdminIdentity(identity)) {
        await defaultStorage.auth.signOut().catch(() => {})
        renderGate(
          'Tài khoản Google này chưa được cấp quyền Admin. Hãy dùng Gmail quản trị hoặc cấu hình ADMIN_UIDS / custom claim admin: true.',
        )
        return
      }
      session = identity
      defaultStorage.setCloudSession?.({ enabled: true, uid: user.uid })
      notice = { text: 'Đã xác thực quyền Admin thành công.', kind: 'success' }
      await enterDashboard({ demo: false })
    } catch (err) {
      renderGate(
        err?.code === 'auth/popup-closed-by-user'
          ? 'Bạn đã đóng cửa sổ đăng nhập Google.'
          : 'Không thể đăng nhập Google Admin lúc này. Bạn có thể vào chế độ kiểm thử cục bộ.',
      )
    }
  }

  function bindEvents() {
    root.addEventListener('click', async (e) => {
      if (e.target.closest('[data-gate-google]')) {
        handleGoogleAdminLogin()
        return
      }
      if (e.target.closest('[data-gate-demo]')) {
        notice = { text: '', kind: 'info' }
        await enterDashboard({ demo: true })
        return
      }
      if (e.target.closest('[data-logout]')) {
        await handleLogout(false)
        return
      }
      if (e.target.closest('[data-refresh]')) {
        await loadQuotas()
        notice = { text: 'Đã cập nhật dữ liệu mới nhất.', kind: 'info' }
        renderDashboard()
        return
      }
      const tabBtn = e.target.closest('[data-tab]')
      if (tabBtn) {
        const nextTab = tabBtn.dataset.tab
        activeTab = ['accounts', 'pages', 'settings', 'trash'].includes(nextTab) ? nextTab : 'accounts'
        renderDashboard()
        return
      }
      const filterBtn = e.target.closest('[data-page-filter]')
      if (filterBtn) {
        const nextFilter = filterBtn.dataset.pageFilter
        pageFilter = ['all', 'paid', 'unpaid'].includes(nextFilter) ? nextFilter : 'all'
        renderDashboard()
        return
      }
      const openBillingBtn = e.target.closest('[data-open-billing]')
      if (openBillingBtn) {
        editingBillingId = openBillingBtn.dataset.openBilling
        renderDashboard()
        return
      }
      if (
        e.target.closest('[data-close-billing]') ||
        (e.target.matches('[data-close-billing-backdrop]') && editingBillingId)
      ) {
        editingBillingId = null
        renderDashboard()
        return
      }
      const paidBtn = e.target.closest('[data-toggle-paid]')
      if (paidBtn) {
        const albumId = paidBtn.dataset.togglePaid
        const nextPaid = paidBtn.dataset.nextPaid === '1'
        const target = pages.find((p) => p.id === albumId)
        const resolvedPlan = String(target?.planName || siteConfig.defaultPlanName || '').trim()
        const resolvedPrice = Math.max(0, Number(target?.priceVnd ?? siteConfig.defaultPriceVnd ?? 0))
        try {
          await defaultStorage.publicPages.setPagePaidStatus(albumId, {
            isPaid: nextPaid,
            planName: resolvedPlan,
            priceVnd: resolvedPrice,
          })
          pages = pages.map((p) =>
            p.id === albumId
              ? {
                  ...p,
                  isPaid: nextPaid,
                  planName: resolvedPlan,
                  priceVnd: resolvedPrice,
                  paidAt: nextPaid ? Date.now() : null,
                }
              : p,
          )
          notice = {
            text: nextPaid
              ? `Đã mở khóa (kích hoạt) chia sẻ công khai cho trang "${albumId}".`
              : `Đã khóa lại trang "${albumId}" về chế độ Dùng thử.`,
            kind: 'success',
          }
        } catch (err) {
          notice = { text: err?.message || 'Không thể cập nhật trạng thái thanh toán.', kind: 'error' }
        }
        renderDashboard()
        return
      }
      const saveLimitBtn = e.target.closest('[data-save-limit]')
      if (saveLimitBtn) {
        const uid = saveLimitBtn.dataset.saveLimit
        const input = root.querySelector(`[data-limit-input="${CSS.escape(uid)}"]`)
        const mb = Math.max(10, Math.min(10240, Number(input?.value || 50)))
        await defaultStorage.admin.updateQuota(uid, { storageLimitBytes: mb * 1024 * 1024 }, { asAdmin: true })
        await loadQuotas()
        notice = { text: `Đã cập nhật hạn mức ${mb} MB cho tài khoản ${uid}.`, kind: 'success' }
        renderDashboard()
        return
      }
      const actionBtn = e.target.closest('[data-action]')
      if (actionBtn) {
        const uid = actionBtn.dataset.uid
        const act = actionBtn.dataset.action
        if (act === 'suspend') {
          await defaultStorage.admin.suspendAccount(uid)
          notice = { text: `Đã tạm khóa tài khoản ${uid}.`, kind: 'info' }
        } else if (act === 'trash') {
          await defaultStorage.admin.softDeleteAccount(uid)
          notice = { text: `Đã chuyển tài khoản ${uid} vào Thùng rác (giữ an toàn 30 ngày).`, kind: 'info' }
        } else if (act === 'restore') {
          await defaultStorage.admin.restoreAccount(uid)
          notice = { text: `Đã khôi phục tài khoản ${uid} về trạng thái hoạt động.`, kind: 'success' }
        }
        await loadQuotas()
        renderDashboard()
        return
      }
      if (e.target.closest('[data-run-cleanup]')) {
        try {
          const result = await defaultStorage.admin.runExpiredTrashCleanup({
            allowLocalCleanup: isDemoMode,
          })
          notice = { text: result.message, kind: result.ok ? 'success' : 'error' }
          await loadQuotas()
          renderDashboard()
        } catch (err) {
          notice = { text: err?.message || 'Lỗi khi chạy dọn dẹp thùng rác.', kind: 'error' }
          renderDashboard()
        }
      }
    })

    root.addEventListener('submit', async (e) => {
      if (e.target.matches('[data-billing-form]')) {
        e.preventDefault()
        const albumId = e.target.dataset.billingForm
        const target = pages.find((p) => p.id === albumId)
        const fd = new FormData(e.target)
        const planName = String(fd.get('planName') || '').trim() || siteConfig.defaultPlanName
        const priceVnd = Math.max(0, Number(fd.get('priceVnd') || 0))
        try {
          await defaultStorage.publicPages.setPagePaidStatus(albumId, {
            isPaid: target?.isPaid === true,
            planName,
            priceVnd,
          })
          pages = pages.map((p) => (p.id === albumId ? { ...p, planName, priceVnd } : p))
          notice = {
            text: `Đã cập nhật gói "${planName}" (${formatVnd(priceVnd)}) cho trang "${albumId}".`,
            kind: 'success',
          }
          editingBillingId = null
        } catch (err) {
          notice = { text: err?.message || 'Không thể lưu thông tin gói cước lên Firestore.', kind: 'error' }
        }
        renderDashboard()
        return
      }
      if (!e.target.matches('[data-site-config-form]')) return
      e.preventDefault()
      const fd = new FormData(e.target)
      const plans = [0, 1, 2].map((idx) => {
        const rawFeatures = String(fd.get(`plan_${idx}_features`) || '')
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 12)
        return {
          id: String(fd.get(`plan_${idx}_id`) || ['standard', 'pro', 'vip'][idx]).trim(),
          name: String(fd.get(`plan_${idx}_name`) || '').trim() || ['Tiêu chuẩn', 'Nâng cao', 'VIP'][idx],
          priceVnd: Math.max(0, Math.round(Number(fd.get(`plan_${idx}_priceVnd`) || 0))),
          badge: String(fd.get(`plan_${idx}_badge`) || '').trim().slice(0, 40),
          desc: String(fd.get(`plan_${idx}_desc`) || '').trim().slice(0, 180),
          features: rawFeatures,
        }
      })
      const nextCfg = {
        ownerName: String(fd.get('ownerName') || '').trim(),
        taxCode: String(fd.get('taxCode') || 'Đang cập nhật').trim() || 'Đang cập nhật',
        supportEmail: String(fd.get('supportEmail') || '').trim(),
        supportPhone: String(fd.get('supportPhone') || '').trim(),
        address: String(fd.get('address') || '').trim(),
        defaultPlanName: String(fd.get('defaultPlanName') || '').trim(),
        defaultPriceVnd: Math.max(0, Number(fd.get('defaultPriceVnd') || 0)),
        billingEnabled: fd.get('billingEnabled') === '1',
        activePlanNotice: String(fd.get('activePlanNotice') || '').trim().slice(0, 200),
        plans,
        bankName: String(fd.get('bankName') || '').trim(),
        bankAccountNumber: String(fd.get('bankAccountNumber') || '').trim(),
        bankAccountHolder: String(fd.get('bankAccountHolder') || '').trim(),
        bankTransferPrefix: String(fd.get('bankTransferPrefix') || 'SKN').trim() || 'SKN',
        bankQrUrl: String(fd.get('bankQrUrl') || '').trim(),
        bankQrPayload: String(fd.get('bankQrPayload') || '').trim(),
      }
      try {
        const saved = await defaultStorage.siteConfig.savePublicConfig(nextCfg)
        siteConfig = { ...DEFAULT_SITE_CONFIG, ...saved, plans: normalizePlans(saved.plans) }
        notice = {
          text: isDemoMode
            ? 'Đã lưu cấu hình Pháp lý, 3 Gói dịch vụ & Thanh toán (cục bộ localProvider).'
            : 'Đã lưu cấu hình Pháp lý, 3 Gói dịch vụ & Thanh toán lên Firestore (site_config/public).',
          kind: 'success',
        }
      } catch (err) {
        notice = { text: err?.message || 'Không thể lưu cấu hình. Kiểm tra quyền Admin.', kind: 'error' }
      }
      renderDashboard()
    })

    root.addEventListener('change', async (e) => {
      const toggle = e.target.closest('[data-toggle-mode]')
      if (!toggle) return
      const uid = toggle.dataset.uid
      const mode = toggle.dataset.toggleMode
      const target = quotas.find((q) => q.uid === uid)
      if (!target) return
      const set = new Set(Array.isArray(target.allowedModes) ? target.allowedModes : SECURITY_CONFIG.manageableModes)
      if (toggle.checked) set.add(mode)
      else set.delete(mode)
      await defaultStorage.admin.updateQuota(uid, { allowedModes: [...set] }, { asAdmin: true })
      await loadQuotas()
      notice = {
        text: `${toggle.checked ? 'Đã bật' : 'Đã tắt'} mode "${MODE_LABELS[mode] || mode}" cho ${target.username || uid}.`,
        kind: 'success',
      }
      renderDashboard()
    })

    root.addEventListener('input', (e) => {
      if (e.target.matches('[data-search]')) {
        searchQuery = e.target.value
        renderDashboard()
        const input = root.querySelector('[data-search]')
        if (input) {
          input.focus()
          input.setSelectionRange(searchQuery.length, searchQuery.length)
        }
      }
    })

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && editingBillingId) {
        editingBillingId = null
        renderDashboard()
      }
    })
  }

  async function init() {
    bindEvents()
    // Hỗ trợ ?demo=1 để xem nhanh trên trình duyệt / kiểm thử tự động
    const params = new URLSearchParams(globalThis.location?.search || '')
    if (params.get('demo') === '1') {
      await enterDashboard({ demo: true })
      return
    }
    const saved = await defaultStorage.getMeta(LOCAL_SESSION_KEY, null)
    if (saved && isAdminIdentity(saved)) {
      session = saved
      if (saved.isCloud && saved.uid) {
        defaultStorage.setCloudSession?.({ enabled: true, uid: saved.uid })
      }
      await enterDashboard({ demo: !saved.isCloud })
      return
    }
    renderGate()
  }

  init().catch((err) => {
    console.error('Lỗi khởi động trang quản trị:', err)
    renderGate('Không thể khởi tạo trang quản trị. Vui lòng thử tải lại.')
  })
}

createAdminController()
