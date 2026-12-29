// Trang Quản Trị Hệ Thống (Admin Dashboard — Zero-Knowledge, lazy-loaded sau xác thực server-side):
// - Chỉ hiển thị siêu dữ liệu vận hành từ nhánh admin_quotas (không đọc được nội dung riêng tư đã mã hóa hay mật khẩu khách).
// - Chỉ được nạp động sau khi Firestore Rules xác nhận quyền Admin thực tế trên máy chủ.
// - Tự động đăng xuất sau 20 phút không thao tác chuột/phím/chạm.
// - Quản lý vòng đời Active -> Suspended -> Trash (đếm ngược 30 ngày), khóa bảo trì toàn trang & biểu tượng Bộ Công Thương.

import { isCleanupWorkerConfigured, SECURITY_CONFIG } from '../../config/security.js'
import { escapeHtml, renderBrandLogoSvg } from '../../core/dom.js'
import { formatBytes } from '../../core/guard.js'
import { defaultStorage } from '../../storage/storage.js'
import { buildPublicAlbumUrl, DEFAULT_SITE_CONFIG, formatVnd, normalizePlans } from '../legal/legal.js'

const LOCAL_SESSION_KEY = 'skn_active_session_v1'
const QUOTA_WARNING_STORAGE_KEY = 'lkn_admin_quota_warning_pct_v1'
const DEFAULT_QUOTA_WARNING_PCT = 80
const CRITICAL_QUOTA_WARNING_PCT = 90
const R2_FREE_LIMIT_BYTES = 10 * 1024 * 1024 * 1024
const FIRESTORE_FREE_LIMIT_BYTES = 1 * 1024 * 1024 * 1024
const FIRESTORE_FREE_READS_PER_DAY = 50000
const FIRESTORE_FREE_WRITES_PER_DAY = 20000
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

function clampWarningThreshold(value) {
  const num = Math.round(Number(value))
  if (!Number.isFinite(num)) return DEFAULT_QUOTA_WARNING_PCT
  return Math.max(50, Math.min(95, num))
}

function loadQuotaWarningThreshold() {
  try {
    const raw = globalThis.localStorage?.getItem(QUOTA_WARNING_STORAGE_KEY)
    if (raw == null || raw === '') return DEFAULT_QUOTA_WARNING_PCT
    return clampWarningThreshold(raw)
  } catch {
    return DEFAULT_QUOTA_WARNING_PCT
  }
}

function saveQuotaWarningThreshold(value) {
  const next = clampWarningThreshold(value)
  try {
    globalThis.localStorage?.setItem(QUOTA_WARNING_STORAGE_KEY, String(next))
  } catch {
    // ignore storage quota errors
  }
  return next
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

export async function mountAdminDashboard({
  root: providedRoot = null,
  user = null,
  preVerified = false,
  storage = defaultStorage,
  onSignOut = null,
} = {}) {
  const root = providedRoot || document.getElementById('admin-root')
  if (!root) return
  const store = storage || defaultStorage
  let session = user
    ? {
        uid: user.uid,
        email: user.email || '',
        gmailVerified: Boolean(user.emailVerified),
        isCloud: true,
      }
    : null
  const isDemoMode = false
  let quotas = []
  let pages = []
  let siteConfig = { ...DEFAULT_SITE_CONFIG }
  let activeTab = 'accounts'
  let searchQuery = ''
  let pageFilter = 'all'
  let editingBillingId = null
  let pendingConfirm = null
  let confirmBusy = false
  let quotasCursor = null
  let quotasHasMore = false
  let loadingMoreQuotas = false
  let pagesCursor = null
  let pagesHasMore = false
  let loadingMorePages = false
  let quotaWarningThreshold = loadQuotaWarningThreshold()
  let notice = { text: '', kind: 'info' }
  let lastActivityAt = Date.now()
  let idleIntervalId = null
  let eventsBound = false

  function withTimeout(promise, ms, label = 'Hết thời gian chờ kết nối máy chủ.') {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(label)), ms)
      Promise.resolve(promise)
        .then((val) => {
          clearTimeout(timer)
          resolve(val)
        })
        .catch((err) => {
          clearTimeout(timer)
          reject(err)
        })
    })
  }

  function resetIdleTimer() {
    lastActivityAt = Date.now()
  }

  function startIdleWatcher() {
    if (idleIntervalId) clearInterval(idleIntervalId)
    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart']
    events.forEach((evt) => document.addEventListener(evt, resetIdleTimer, { passive: true }))
    idleIntervalId = setInterval(() => {
      if (!session) return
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
    if (idleIntervalId) clearInterval(idleIntervalId)
    try {
      await store.auth.signOut()
    } catch {
      // Ignore if offline/local
    }
    try {
      await store.setMeta(LOCAL_SESSION_KEY, null)
    } catch {
      // ignore
    }
    store.setCloudSession?.({ enabled: false, uid: null })
    session = null
    if (typeof onSignOut === 'function') {
      await onSignOut(isIdle)
      return
    }
    globalThis.location?.assign?.('./')
  }

  async function loadQuotas() {
    const errors = []
    const fetchQuotas = () =>
      typeof store.admin.listQuotasPage === 'function'
        ? store.admin.listQuotasPage({ limitCount: 200, cursor: null })
        : store.admin.listQuotas().then((items) => ({ items: Array.isArray(items) ? items : [], nextCursor: null, hasMore: false }))
    const fetchPages = () =>
      typeof store.publicPages.listAllPagesPage === 'function'
        ? store.publicPages.listAllPagesPage({ limitCount: 200, cursor: null })
        : store.publicPages.listAllPages().then((items) => ({ items: Array.isArray(items) ? items : [], nextCursor: null, hasMore: false }))

    const [qRes, cfgRes, pRes] = await Promise.allSettled([
      withTimeout(fetchQuotas(), 8000, 'Tải danh sách tài khoản quá thời gian chờ.'),
      withTimeout(store.siteConfig.getPublicConfig(), 6000, 'Tải cấu hình quá thời gian chờ.'),
      withTimeout(fetchPages(), 8000, 'Tải danh sách trang quá thời gian chờ.'),
    ])

    if (qRes.status === 'fulfilled' && qRes.value && Array.isArray(qRes.value.items)) {
      quotas = qRes.value.items
      quotasCursor = qRes.value.nextCursor || null
      quotasHasMore = Boolean(qRes.value.hasMore && quotasCursor)
    } else {
      quotas = []
      quotasCursor = null
      quotasHasMore = false
      if (qRes.status === 'rejected') {
        errors.push(qRes.reason?.message || 'Không thể tải danh sách tài khoản từ Cloud Firestore.')
      }
    }
    quotas.sort((a, b) => toMillis(b.lastActiveAt || b.updatedAt) - toMillis(a.lastActiveAt || a.updatedAt))

    if (cfgRes.status === 'fulfilled' && cfgRes.value && typeof cfgRes.value === 'object') {
      siteConfig = { ...DEFAULT_SITE_CONFIG, ...cfgRes.value }
    }

    if (pRes.status === 'fulfilled' && pRes.value && Array.isArray(pRes.value.items)) {
      pages = pRes.value.items
      pagesCursor = pRes.value.nextCursor || null
      pagesHasMore = Boolean(pRes.value.hasMore && pagesCursor)
    } else {
      pages = []
      pagesCursor = null
      pagesHasMore = false
      if (pRes.status === 'rejected') {
        errors.push(pRes.reason?.message || 'Không thể tải danh sách trang từ Cloud Firestore.')
      }
    }

    if (errors.length) {
      notice = { text: errors.join(' · '), kind: 'error' }
    }
  }

  async function loadMoreQuotas() {
    if (loadingMoreQuotas || !quotasHasMore || !quotasCursor) return
    if (typeof store.admin.listQuotasPage !== 'function') return
    loadingMoreQuotas = true
    renderDashboard()
    try {
      const res = await withTimeout(
        store.admin.listQuotasPage({ limitCount: 200, cursor: quotasCursor }),
        8000,
        'Tải thêm tài khoản quá thời gian chờ.',
      )
      const existing = new Set(quotas.map((q) => String(q?.uid || '')))
      for (const item of res?.items || []) {
        const uid = String(item?.uid || '')
        if (uid && !existing.has(uid)) {
          existing.add(uid)
          quotas.push(item)
        }
      }
      quotas.sort((a, b) => toMillis(b.lastActiveAt || b.updatedAt) - toMillis(a.lastActiveAt || a.updatedAt))
      quotasCursor = res?.nextCursor || null
      quotasHasMore = Boolean(res?.hasMore && quotasCursor)
      notice = { text: `Đã tải thêm danh sách tài khoản (hiện có ${quotas.length}).`, kind: 'info' }
    } catch (err) {
      notice = { text: err?.message || 'Không thể tải thêm tài khoản.', kind: 'error' }
    } finally {
      loadingMoreQuotas = false
      renderDashboard()
    }
  }

  async function loadMorePages() {
    if (loadingMorePages || !pagesHasMore || !pagesCursor) return
    if (typeof store.publicPages.listAllPagesPage !== 'function') return
    loadingMorePages = true
    renderDashboard()
    try {
      const res = await withTimeout(
        store.publicPages.listAllPagesPage({ limitCount: 200, cursor: pagesCursor }),
        8000,
        'Tải thêm trang kỷ niệm quá thời gian chờ.',
      )
      const existing = new Set(pages.map((p) => String(p?.id || '')))
      for (const item of res?.items || []) {
        const id = String(item?.id || '')
        if (id && !existing.has(id)) {
          existing.add(id)
          pages.push(item)
        }
      }
      pagesCursor = res?.nextCursor || null
      pagesHasMore = Boolean(res?.hasMore && pagesCursor)
      notice = { text: `Đã tải thêm danh sách trang (hiện có ${pages.length}).`, kind: 'info' }
    } catch (err) {
      notice = { text: err?.message || 'Không thể tải thêm trang kỷ niệm.', kind: 'error' }
    } finally {
      loadingMorePages = false
      renderDashboard()
    }
  }

  function findUnsyncedAlbumOwners() {
    const syncedUids = new Set(quotas.map((q) => String(q?.uid || '').trim()).filter(Boolean))
    const missingMap = new Map()
    for (const p of pages) {
      const ownerId = String(p?.ownerId || '').trim()
      if (!ownerId || syncedUids.has(ownerId)) continue
      const existing = missingMap.get(ownerId)
      if (existing) {
        existing.albumCount += 1
        if (!existing.ownerDisplay && p?.ownerDisplay) existing.ownerDisplay = String(p.ownerDisplay)
      } else {
        missingMap.set(ownerId, {
          uid: ownerId,
          ownerDisplay: String(p?.ownerDisplay || ownerId),
          albumCount: 1,
        })
      }
    }
    return [...missingMap.values()]
  }

  function sumMediaBytesFromAlbums() {
    let total = 0
    for (const p of pages) {
      total += Math.max(0, Number(p?.coverMedia?.sizeBytes || 0))
      const gallery = Array.isArray(p?.gallery) ? p.gallery : []
      for (const item of gallery) {
        total += Math.max(0, Number(item?.media?.sizeBytes || 0))
      }
    }
    return total
  }

  function estimateFirestoreBytes() {
    try {
      const serialized = JSON.stringify({ quotas, pages, siteConfig })
      if (typeof TextEncoder !== 'undefined') {
        return new TextEncoder().encode(serialized).length
      }
      return serialized.length
    } catch {
      return 0
    }
  }

  function buildQuotaMetric({ id, label, used, limit, formatValue, note }) {
    const safeUsed = Math.max(0, Number(used || 0))
    const safeLimit = Math.max(1, Number(limit || 1))
    const remaining = Math.max(0, safeLimit - safeUsed)
    const rawPct = (safeUsed / safeLimit) * 100
    const pct = Math.min(100, Number(rawPct.toFixed(rawPct >= 10 ? 1 : 2)))
    const level =
      rawPct >= CRITICAL_QUOTA_WARNING_PCT
        ? 'crit'
        : rawPct >= quotaWarningThreshold
          ? 'warn'
          : 'ok'
    return {
      id,
      label,
      used: safeUsed,
      limit: safeLimit,
      remaining,
      pct,
      rawPct,
      level,
      usedLabel: formatValue(safeUsed),
      remainingLabel: formatValue(remaining),
      limitLabel: formatValue(safeLimit),
      note,
    }
  }

  function computeResourceMonitoring() {
    const r2FromQuotas = quotas.reduce((sum, q) => sum + Math.max(0, Number(q?.storageUsedBytes || 0)), 0)
    const r2FromAlbums = sumMediaBytesFromAlbums()
    const r2UsedBytes = Math.max(r2FromQuotas, r2FromAlbums)
    const firestoreBytes = estimateFirestoreBytes()
    const fsUsage =
      typeof store.admin?.getDailyFirestoreUsage === 'function'
        ? store.admin.getDailyFirestoreUsage()
        : { reads: 0, writes: 0 }
    const fmtCount = (n) => `${Math.round(n).toLocaleString('vi-VN')}`
    const metrics = [
      buildQuotaMetric({
        id: 'r2_storage',
        label: 'Cloudflare R2 (Lưu trữ ảnh/media)',
        used: r2UsedBytes,
        limit: R2_FREE_LIMIT_BYTES,
        formatValue: (n) => formatBytes(n),
        note: `Gói miễn phí 10 GB · Nguồn: ${r2FromAlbums > r2FromQuotas ? 'metadata ảnh album' : 'admin_quotas'}. Ảnh mã hóa trong private_albums không cộng được từ client.`,
      }),
      buildQuotaMetric({
        id: 'fs_storage',
        label: 'Firebase Firestore (Dung lượng dữ liệu)',
        used: firestoreBytes,
        limit: FIRESTORE_FREE_LIMIT_BYTES,
        formatValue: (n) => formatBytes(n),
        note: 'Gói Spark 1 GB · Ước tính UTF-8 JSON từ các tài liệu đã tải (admin_quotas, albums, site_config).',
      }),
      buildQuotaMetric({
        id: 'fs_reads',
        label: 'Firestore Lượt đọc / ngày',
        used: Number(fsUsage?.reads || 0),
        limit: FIRESTORE_FREE_READS_PER_DAY,
        formatValue: fmtCount,
        note: 'Gói Spark 50.000/ngày · Theo dõi phiên cục bộ trên trình duyệt Admin (xem số chính xác tại Firebase Console).',
      }),
      buildQuotaMetric({
        id: 'fs_writes',
        label: 'Firestore Lượt ghi / ngày',
        used: Number(fsUsage?.writes || 0),
        limit: FIRESTORE_FREE_WRITES_PER_DAY,
        formatValue: fmtCount,
        note: 'Gói Spark 20.000/ngày · Theo dõi phiên cục bộ trên trình duyệt Admin (xem số chính xác tại Firebase Console).',
      }),
    ]
    const alerts = metrics
      .filter((m) => m.level !== 'ok')
      .sort((a, b) => (a.level === 'crit' ? -1 : 1) - (b.level === 'crit' ? -1 : 1))
    const hasCrit = alerts.some((m) => m.level === 'crit')
    return {
      metrics,
      alerts,
      hasCrit,
      r2UsedBytes,
      missingOwners: findUnsyncedAlbumOwners(),
    }
  }

  function renderWarningBanner(monitoring) {
    if (!monitoring.alerts.length) return ''
    const isCrit = monitoring.hasCrit
    const heading = isCrit
      ? `Cảnh báo Đỏ: ${monitoring.alerts.length} chỉ số sắp chạm trần miễn phí (>= 90%)`
      : `Cảnh báo Vàng: ${monitoring.alerts.length} chỉ số đã đạt ngưỡng ${quotaWarningThreshold}%`
    const items = monitoring.alerts
      .map(
        (m) =>
          `<li><strong>${escapeHtml(m.label)}</strong>: đã dùng <strong>${m.pct}%</strong> (${escapeHtml(m.usedLabel)} / ${escapeHtml(m.limitLabel)}) — còn lại <strong>${escapeHtml(m.remainingLabel)}</strong></li>`,
      )
      .join('')
    return `<section class="ad-alert-banner ${isCrit ? 'is-crit' : 'is-warn'}" role="alert" aria-live="polite">
      <div class="ad-alert-head">
        <strong>${escapeHtml(heading)}</strong>
        <span class="ad-badge ${isCrit ? 'is-trash' : 'is-suspended'}">${isCrit ? 'Nguy cấp' : 'Cần theo dõi'}</span>
      </div>
      <ul class="ad-alert-list">${items}</ul>
    </section>`
  }

  function renderResourceMonitor(monitoring) {
    const levelLabel = (lvl) => (lvl === 'crit' ? 'Nguy cấp' : lvl === 'warn' ? 'Cảnh báo' : 'Bình thường')
    const levelBadge = (lvl) => (lvl === 'crit' ? 'is-trash' : lvl === 'warn' ? 'is-suspended' : 'is-active')
    const cards = monitoring.metrics
      .map(
        (m) => `<article class="ad-monitor-item is-${m.level}">
          <div class="ad-monitor-top">
            <div>
              <h3>${escapeHtml(m.label)}</h3>
              <p class="ad-monitor-ratio">
                Đã dùng: <strong>${escapeHtml(m.usedLabel)}</strong> · Còn lại: <strong>${escapeHtml(m.remainingLabel)}</strong> / ${escapeHtml(m.limitLabel)}
              </p>
            </div>
            <div class="ad-monitor-stat">
              <strong class="ad-monitor-pct">${m.pct}%</strong>
              <span class="ad-badge ${levelBadge(m.level)}">${levelLabel(m.level)}</span>
            </div>
          </div>
          <div class="ad-progress" role="progressbar" aria-label="${escapeHtml(m.label)}" aria-valuenow="${Math.round(m.pct)}" aria-valuemin="0" aria-valuemax="100">
            <span class="ad-progress-fill is-${m.level}" style="width:${Math.max(m.used > 0 ? 1.5 : 0, Math.min(100, m.pct))}%"></span>
          </div>
          <p class="ad-monitor-note">${escapeHtml(m.note)}</p>
        </article>`,
      )
      .join('')
    const missingCount = monitoring.missingOwners.length
    return `<section class="ad-card ad-monitor-card" aria-label="Giám sát hạn mức và lưu lượng R2 và Firebase">
      <div class="ad-card-head">
        <div>
          <h2>Giám sát Hạn mức &amp; Lưu lượng (R2 &amp; Firebase)</h2>
          <p>
            Tài khoản đã đồng bộ: <strong>${quotas.length.toLocaleString('vi-VN')}</strong> ·
            Chưa đồng bộ quota: <strong>${missingCount.toLocaleString('vi-VN')}</strong> ·
            Trang/Album công khai &amp; chia sẻ: <strong>${pages.length.toLocaleString('vi-VN')}</strong>.
            Cảnh báo vàng ở ngưỡng tùy chỉnh, đỏ ở <strong>90%</strong>.
          </p>
        </div>
        <form class="ad-threshold-form" data-threshold-form>
          <label for="ad-warning-threshold">Ngưỡng cảnh báo (%)</label>
          <div class="ad-threshold-controls">
            <input id="ad-warning-threshold" type="number" name="threshold" min="50" max="95" step="1" value="${quotaWarningThreshold}" inputmode="numeric" />
            <button type="submit" class="ad-btn ad-btn-sm ad-btn-primary">Lưu ngưỡng</button>
          </div>
          <small>Lưu trên trình duyệt Admin (localStorage)</small>
        </form>
      </div>
      <div class="ad-monitor-grid">${cards}</div>
    </section>`
  }

  function computeSummary(monitoring) {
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
    return {
      totalAccounts,
      unsyncedAccounts: monitoring?.missingOwners?.length || 0,
      totalStorage: Math.max(totalStorage, monitoring?.r2UsedBytes || 0),
      totalTraffic,
      suspendedOrTrash,
      expiredTrash,
    }
  }

  function renderAccessDenied(message = '') {
    root.innerHTML = `<div class="ad-gate">
      <div class="ad-gate-card">
        ${renderBrandLogoSvg({ size: 44, color: '#fff2a9', title: 'Lưu Kỷ Niệm' })}
        <h1>Không có quyền truy cập</h1>
        <p>${escapeHtml(
          message ||
            'Khu vực quản trị chỉ mở cho tài khoản đã được máy chủ Firestore xác thực quyền Admin.',
        )}</p>
        <div class="ad-gate-actions">
          <button type="button" class="ad-btn ad-btn-danger" data-logout>Đăng xuất về trang chủ</button>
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

    return `<div class="ad-scroll-hint" aria-hidden="true">Vuốt ngang bảng để xem đầy đủ cột →</div>
    <div class="ad-table-wrap">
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
    </div>${
      quotasHasMore
        ? `<div class="ad-pagination-bar" style="display:flex;justify-content:center;padding-top:1rem">
             <button type="button" class="ad-btn" data-load-more-quotas ${loadingMoreQuotas ? 'disabled' : ''}>
               ${loadingMoreQuotas ? 'Đang tải thêm…' : `Tải thêm tài khoản (đang hiện ${quotas.length})`}
             </button>
           </div>`
        : ''
    }`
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
              <button type="button" class="ad-btn ad-btn-sm ad-btn-danger" data-run-cleanup ${cd.expired ? '' : 'disabled title="Chỉ dọn được sau 30 ngày"'}>Dọn mục quá hạn</button>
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
      <div class="ad-scroll-hint" aria-hidden="true">Vuốt ngang bảng để xem đầy đủ cột →</div>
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
      <div class="ad-scroll-hint" aria-hidden="true">Vuốt ngang bảng để xem đầy đủ cột →</div>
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
      </div>${
        pagesHasMore
          ? `<div class="ad-pagination-bar" style="display:flex;justify-content:center;padding-top:1rem">
               <button type="button" class="ad-btn" data-load-more-pages ${loadingMorePages ? 'disabled' : ''}>
                 ${loadingMorePages ? 'Đang tải thêm…' : `Tải thêm trang kỷ niệm (đang hiện ${pages.length})`}
               </button>
             </div>`
          : ''
      }`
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
          <h3>Khóa bảo trì toàn trang</h3>
          <label class="ad-toggle-row">
            <input type="checkbox" name="siteLocked" value="1" ${cfg.siteLocked === true ? 'checked' : ''} />
            <span>
              <strong>Bật chế độ bảo trì / Đang hoàn thiện trang web</strong>
              <small>${
                cfg.siteLocked === true
                  ? 'Đang KHÓA: khách thường chỉ thấy màn hình bảo trì. Chỉ tài khoản Quản trị viên vẫn đăng nhập và mở khóa được.'
                  : 'Đang MỞ: trang web hoạt động bình thường cho khách dùng thử và người dùng.'
              }</small>
            </span>
          </label>
          <label class="ad-field" style="margin-top:0.85rem">
            <span>Nội dung thông báo bảo trì hiển thị cho khách</span>
            <input type="text" name="maintenanceMessage" maxlength="240" value="${escapeHtml(cfg.maintenanceMessage || '')}" placeholder="Hệ thống đang được nâng cấp & hoàn thiện, vui lòng quay lại sau." />
          </label>
        </div>

        <div class="ad-settings-section">
          <h3>Thông tin chủ sở hữu &amp; Pháp lý</h3>
          <div class="ad-form-grid">
            <label class="ad-field">
              <span>Tên chủ sở hữu / Hộ kinh doanh</span>
              <input type="text" name="ownerName" maxlength="120" value="${escapeHtml(cfg.ownerName || '')}" placeholder="Ví dụ: Hộ KD Lưu Kỷ Niệm" />
            </label>
            <label class="ad-field">
              <span>Mã số thuế (MST)</span>
              <input type="text" name="taxCode" maxlength="60" value="${escapeHtml(cfg.taxCode || 'Đang cập nhật')}" placeholder="Đang cập nhật" />
            </label>
            <label class="ad-field">
              <span>Email hỗ trợ (CSKH — để trống nếu chưa công bố)</span>
              <input type="email" name="supportEmail" maxlength="120" value="${escapeHtml(cfg.supportEmail || '')}" placeholder="Ví dụ: hotro@tenmien.com" />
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
          <h3>Biểu tượng "Đã thông báo Bộ Công Thương" (Tùy chọn)</h3>
          <label class="ad-toggle-row">
            <input type="checkbox" name="bctBadgeEnabled" value="1" ${cfg.bctBadgeEnabled === true ? 'checked' : ''} />
            <span>
              <strong>Hiển thị biểu tượng Bộ Công Thương ở Footer</strong>
              <small>Chỉ bật sau khi website đã hoàn tất thủ tục và được cấp ảnh + đường dẫn xác nhận.</small>
            </span>
          </label>
          <div class="ad-form-grid" style="margin-top:0.85rem">
            <label class="ad-field">
              <span>URL ảnh biểu tượng Bộ Công Thương</span>
              <input type="url" name="bctBadgeUrl" maxlength="512" value="${escapeHtml(cfg.bctBadgeUrl || '')}" placeholder="https://media.luukyniem.com/logo-bct.png" />
            </label>
            <label class="ad-field">
              <span>Đường dẫn xác nhận trên online.gov.vn</span>
              <input type="url" name="bctBadgeLink" maxlength="512" value="${escapeHtml(cfg.bctBadgeLink || '')}" placeholder="http://online.gov.vn/Home/WebDetails/..." />
            </label>
          </div>
        </div>

        <div class="ad-settings-section">
          <h3>Chế độ thu phí &amp; 3 Gói dịch vụ (Tiêu chuẩn — Nâng cao — VIP)</h3>
          ${(() => {
            const unpaidCount = pages.filter((p) => p.isPaid !== true).length
            return `<label class="ad-toggle-row">
              <input type="checkbox" name="billingEnabled" value="1" ${cfg.billingEnabled === true ? 'checked' : ''} />
              <span>
                <strong>Bật thu phí mở khóa Link &amp; Mã QR công khai</strong>
                <small>${
                  cfg.billingEnabled === true
                    ? `Đang BẬT thu phí: ${unpaidCount} trang chưa mở khóa (isPaid: false) đang hiện hướng dẫn thanh toán.`
                    : `Đang TẮT thu phí (giai đoạn ra mắt): mọi người dùng được trải nghiệm 100% đặc quyền VIP & mã QR miễn phí. (Lưu ý: nếu bật, sẽ có ${unpaidCount} trang chưa mở khóa chuyển sang chế độ chờ thanh toán.)`
                }</small>
              </span>
            </label>`
          })()}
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
              <input type="text" name="bankTransferPrefix" maxlength="24" value="${escapeHtml(cfg.bankTransferPrefix || 'LKN')}" placeholder="LKN" />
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

  function getFilteredQuotas() {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return quotas
    return quotas.filter(
      (q) =>
        String(q.username || '').toLowerCase().includes(query) ||
        String(q.email || '').toLowerCase().includes(query) ||
        String(q.uid || '').toLowerCase().includes(query),
    )
  }

  function getFilteredPages() {
    const query = searchQuery.trim().toLowerCase()
    return pages.filter((p) => {
      if (pageFilter === 'paid' && p.isPaid !== true) return false
      if (pageFilter === 'unpaid' && p.isPaid === true) return false
      if (!query) return true
      return (
        String(p.title || '').toLowerCase().includes(query) ||
        String(p.id || '').toLowerCase().includes(query) ||
        String(p.ownerDisplay || p.ownerId || '').toLowerCase().includes(query)
      )
    })
  }

  function updateFilteredTableDom() {
    if (activeTab === 'accounts') {
      const wrap = root.querySelector('[data-accounts-table-wrap]')
      if (wrap) wrap.innerHTML = renderAccountsTable(getFilteredQuotas())
    } else if (activeTab === 'pages') {
      const wrap = root.querySelector('[data-pages-table-wrap]')
      if (wrap) wrap.innerHTML = renderPagesTable(getFilteredPages())
    }
  }

  function renderDashboard() {
    const monitoring = computeResourceMonitoring()
    const sum = computeSummary(monitoring)
    const filtered = getFilteredQuotas()
    const filteredPages = getFilteredPages()

    const reconcileNote = monitoring.missingOwners.length
      ? `<div class="ad-reconcile-note" role="status">
          <strong>Phát hiện ${monitoring.missingOwners.length} chủ album chưa đồng bộ hồ sơ <code>admin_quotas</code>:</strong>
          ${monitoring.missingOwners
            .map(
              (o) =>
                `<span>${escapeHtml(o.ownerDisplay)} (<code>${escapeHtml(o.uid)}</code> · ${o.albumCount} album)</span>`,
            )
            .join(', ')}.
          Hồ sơ sẽ tự động ghi nhận khi người dùng đăng nhập lại.
        </div>`
      : ''

    const activeEmail = session?.email || 'Admin'

    root.innerHTML = `<header class="ad-header">
        <div class="ad-brand">
          ${renderBrandLogoSvg({ size: 30, color: '#fff2a9' })}
          <div class="ad-brand-text">
            <h1>Lưu Kỷ Niệm · Admin</h1>
            <p>Zero-Knowledge · ${escapeHtml(activeEmail)}</p>
          </div>
        </div>
        <div class="ad-header-actions">
          <span class="ad-session-timer" data-idle-timer>Tự đăng xuất: 20:00</span>
          <button type="button" class="ad-btn" data-refresh>Làm mới</button>
          <button type="button" class="ad-btn ad-btn-danger" data-logout>Đăng xuất về trang chủ</button>
        </div>
      </header>
      <main class="ad-main">
        ${renderWarningBanner(monitoring)}
        ${
          siteConfig.siteLocked === true
            ? '<div class="ad-notice">Trang web hiện đang ở <strong>chế độ bảo trì (khóa truy cập khách)</strong>. Vào mục <strong>Pháp lý &amp; Thanh toán</strong> để mở lại khi đã hoàn tất.</div>'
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
            <span class="ad-kpi-sub">${
              sum.unsyncedAccounts
                ? `Còn ${sum.unsyncedAccounts} chủ album chờ đồng bộ khi đăng nhập lại`
                : 'Chỉ hiển thị siêu dữ liệu vận hành'
            }</span>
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

        ${renderResourceMonitor(monitoring)}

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
                 </div>${reconcileNote}<div data-accounts-table-wrap>${renderAccountsTable(filtered)}</div>`
              : activeTab === 'pages'
                ? `<div data-pages-table-wrap>${renderPagesTable(filteredPages)}</div>`
                : activeTab === 'settings'
                  ? renderSettingsForm()
                  : renderTrashTable()
          }
        </section>
      </main>
      ${renderBillingModal()}
      ${renderConfirmModal()}`
  }

  function renderConfirmModal() {
    if (!pendingConfirm) return ''
    return `<div class="ad-modal-backdrop" data-confirm-backdrop role="alertdialog" aria-modal="true" aria-label="${escapeHtml(pendingConfirm.title)}">
      <div class="ad-modal-card">
        <div class="ad-modal-head">
          <div>
            <h3>${escapeHtml(pendingConfirm.title)}</h3>
            ${pendingConfirm.subtitle ? `<p>${escapeHtml(pendingConfirm.subtitle)}</p>` : ''}
          </div>
          <button type="button" class="ad-btn ad-btn-sm" data-confirm-cancel ${confirmBusy ? 'disabled' : ''} aria-label="Đóng">Đóng ×</button>
        </div>
        <div class="ad-modal-body">
          <p style="margin:0;font-size:0.9rem;line-height:1.55;color:var(--ad-ink)">${escapeHtml(pendingConfirm.message)}</p>
        </div>
        <div class="ad-modal-actions">
          <button type="button" class="ad-btn" data-confirm-cancel ${confirmBusy ? 'disabled' : ''}>Hủy</button>
          <button type="button" class="ad-btn ad-btn-danger" data-confirm-ok ${confirmBusy ? 'disabled' : ''}>
            ${confirmBusy ? 'Đang xử lý…' : escapeHtml(pendingConfirm.confirmLabel || 'Xác nhận')}
          </button>
        </div>
      </div>
    </div>`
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

  async function enterDashboard() {
    resetIdleTimer()
    notice = { text: 'Đã xác thực quyền Quản trị viên. Đang tải dữ liệu từ máy chủ…', kind: 'info' }
    renderDashboard()
    startIdleWatcher()
    await loadQuotas()
    if (notice.kind === 'info') {
      notice = { text: 'Đã xác thực quyền Quản trị viên từ máy chủ Firestore.', kind: 'success' }
    }
    renderDashboard()
  }

  function bindEvents() {
    if (eventsBound) return
    eventsBound = true
    root.addEventListener('click', async (e) => {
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
        (e.target.closest('[data-confirm-cancel]') ||
          (e.target.matches('[data-confirm-backdrop]') && pendingConfirm)) &&
        !confirmBusy
      ) {
        pendingConfirm = null
        renderDashboard()
        return
      }
      if (e.target.closest('[data-confirm-ok]') && pendingConfirm && !confirmBusy) {
        const actionFn = pendingConfirm.onConfirm
        confirmBusy = true
        renderDashboard()
        try {
          await actionFn()
        } catch (err) {
          notice = { text: err?.message || 'Thao tác thất bại. Vui lòng thử lại.', kind: 'error' }
        } finally {
          confirmBusy = false
          pendingConfirm = null
          renderDashboard()
        }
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
        const applyPaidChange = async () => {
          await store.publicPages.setPagePaidStatus(albumId, {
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
        }
        if (!nextPaid) {
          pendingConfirm = {
            title: 'Xác nhận khóa lại trang kỷ niệm',
            subtitle: `${target?.title || albumId} · ID: ${albumId}`,
            message:
              'Khi khóa lại về chế độ Dùng thử, đường link và mã QR công khai của khách hàng đang chia sẻ sẽ tạm ngưng truy cập ngay lập tức. Bạn có chắc muốn khóa lại?',
            confirmLabel: 'Xác nhận khóa lại',
            onConfirm: applyPaidChange,
          }
          renderDashboard()
          return
        }
        try {
          await applyPaidChange()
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
        try {
          await store.admin.updateQuota(uid, { storageLimitBytes: mb * 1024 * 1024 }, { asAdmin: true })
          await loadQuotas()
          notice = { text: `Đã cập nhật hạn mức ${mb} MB cho tài khoản ${uid}.`, kind: 'success' }
        } catch (err) {
          notice = {
            text: err?.message || `Không thể cập nhật hạn mức cho tài khoản ${uid}.`,
            kind: 'error',
          }
        }
        renderDashboard()
        return
      }
      const actionBtn = e.target.closest('[data-action]')
      if (actionBtn) {
        const uid = actionBtn.dataset.uid
        const act = actionBtn.dataset.action
        const target = quotas.find((q) => q.uid === uid)
        const displayName = target?.username || target?.email || uid
        if (act === 'suspend') {
          pendingConfirm = {
            title: 'Xác nhận tạm khóa tài khoản',
            subtitle: `${displayName} · UID: ${uid}`,
            message:
              'Tài khoản này sẽ bị tạm khóa đăng nhập cho tới khi bạn mở khóa lại. Dữ liệu vẫn được giữ nguyên an toàn. Bạn có chắc muốn tạm khóa?',
            confirmLabel: 'Xác nhận tạm khóa',
            onConfirm: async () => {
              await store.admin.suspendAccount(uid)
              notice = { text: `Đã tạm khóa tài khoản ${displayName}.`, kind: 'info' }
              await loadQuotas()
            },
          }
          renderDashboard()
          return
        }
        if (act === 'trash') {
          pendingConfirm = {
            title: 'Chuyển tài khoản vào Thùng rác',
            subtitle: `${displayName} · UID: ${uid}`,
            message:
              'Tài khoản sẽ bị khóa truy cập và chuyển vào mục chờ xóa 30 ngày (có thể khôi phục trước khi hết hạn). Bạn có chắc chắn muốn chuyển vào Thùng rác?',
            confirmLabel: 'Chuyển Thùng rác',
            onConfirm: async () => {
              await store.admin.softDeleteAccount(uid)
              notice = {
                text: `Đã chuyển tài khoản ${displayName} vào Thùng rác (giữ an toàn 30 ngày).`,
                kind: 'info',
              }
              await loadQuotas()
            },
          }
          renderDashboard()
          return
        }
        if (act === 'restore') {
          try {
            await store.admin.restoreAccount(uid)
            notice = { text: `Đã khôi phục tài khoản ${displayName} về trạng thái hoạt động.`, kind: 'success' }
            await loadQuotas()
          } catch (err) {
            notice = {
              text: err?.message || `Không thể khôi phục tài khoản ${displayName}.`,
              kind: 'error',
            }
          }
          renderDashboard()
          return
        }
        return
      }
      if (e.target.closest('[data-load-more-quotas]')) {
        await loadMoreQuotas()
        return
      }
      if (e.target.closest('[data-load-more-pages]')) {
        await loadMorePages()
        return
      }
      if (e.target.closest('[data-run-cleanup]')) {
        const now = Date.now()
        const expiredCount = quotas.filter((q) => q.status === 'trash' && getTrashCountdown(q, now).expired).length
        pendingConfirm = {
          title: 'Xác nhận dọn các mục quá hạn 30 ngày',
          subtitle: `Số mục quá hạn: ${expiredCount}`,
          message:
            'Thao tác này sẽ gửi yêu cầu dọn dẹp toàn bộ tài khoản đã quá hạn lưu giữ 30 ngày trong Thùng rác (theo chính sách bảo vệ Firestore allow delete: if false). Hãy đảm bảo bạn đã kiểm tra kỹ trước khi tiếp tục.',
          confirmLabel: 'Xác nhận dọn dẹp',
          onConfirm: async () => {
            const result = await store.admin.runExpiredTrashCleanup({
              allowLocalCleanup: isDemoMode,
            })
            notice = { text: result.message, kind: result.ok ? 'success' : 'error' }
            await loadQuotas()
          },
        }
        renderDashboard()
      }
    })

    root.addEventListener('submit', async (e) => {
      if (e.target.matches('[data-threshold-form]')) {
        e.preventDefault()
        const fd = new FormData(e.target)
        quotaWarningThreshold = saveQuotaWarningThreshold(fd.get('threshold'))
        notice = {
          text: `Đã lưu ngưỡng cảnh báo hạn mức: ${quotaWarningThreshold}% (cảnh báo đỏ cố định ở 90%) trên trình duyệt này.`,
          kind: 'success',
        }
        renderDashboard()
        return
      }
      if (e.target.matches('[data-billing-form]')) {
        e.preventDefault()
        const albumId = e.target.dataset.billingForm
        const target = pages.find((p) => p.id === albumId)
        const fd = new FormData(e.target)
        const planName = String(fd.get('planName') || '').trim() || siteConfig.defaultPlanName
        const priceVnd = Math.max(0, Number(fd.get('priceVnd') || 0))
        try {
          await store.publicPages.setPagePaidStatus(albumId, {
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
        bankTransferPrefix: String(fd.get('bankTransferPrefix') || 'LKN').trim() || 'LKN',
        bankQrUrl: String(fd.get('bankQrUrl') || '').trim(),
        bankQrPayload: String(fd.get('bankQrPayload') || '').trim(),
        siteLocked: fd.get('siteLocked') === '1',
        maintenanceMessage: String(fd.get('maintenanceMessage') || '').trim().slice(0, 240),
        bctBadgeEnabled: fd.get('bctBadgeEnabled') === '1',
        bctBadgeUrl: String(fd.get('bctBadgeUrl') || '').trim(),
        bctBadgeLink: String(fd.get('bctBadgeLink') || '').trim(),
      }
      const saveSiteCfgNow = async () => {
        const saved = await store.siteConfig.savePublicConfig(nextCfg)
        siteConfig = { ...DEFAULT_SITE_CONFIG, ...saved, plans: normalizePlans(saved.plans) }
        notice = {
          text: 'Đã lưu cấu hình Pháp lý, Bảo trì, Bộ Công Thương, 3 Gói dịch vụ & Thanh toán lên Firestore (site_config/public).',
          kind: 'success',
        }
      }
      const isEnablingBilling = siteConfig.billingEnabled !== true && nextCfg.billingEnabled === true
      if (isEnablingBilling) {
        const unpaidCount = pages.filter((p) => p.isPaid !== true).length
        pendingConfirm = {
          title: 'Xác nhận bật chế độ thu phí',
          subtitle: `${unpaidCount} trang chưa mở khóa (isPaid: false)${pagesHasMore ? ' · chưa tính các trang chưa tải thêm' : ''}`,
          message:
            `Khi bật thu phí, ${unpaidCount} trang kỷ niệm chưa được đánh dấu đã thanh toán sẽ chuyển sang hiển thị hướng dẫn thanh toán thay vì mở miễn phí QR công khai. Bạn có chắc muốn tiếp tục lưu?`,
          confirmLabel: 'Xác nhận bật thu phí',
          onConfirm: saveSiteCfgNow,
        }
        renderDashboard()
        return
      }
      try {
        await saveSiteCfgNow()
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
      const nextChecked = toggle.checked
      const set = new Set(Array.isArray(target.allowedModes) ? target.allowedModes : SECURITY_CONFIG.manageableModes)
      if (nextChecked) set.add(mode)
      else set.delete(mode)
      try {
        await store.admin.updateQuota(uid, { allowedModes: [...set] }, { asAdmin: true })
        await loadQuotas()
        notice = {
          text: `${nextChecked ? 'Đã bật' : 'Đã tắt'} mode "${MODE_LABELS[mode] || mode}" cho ${target.username || uid}.`,
          kind: 'success',
        }
      } catch (err) {
        toggle.checked = !nextChecked
        notice = {
          text: err?.message || `Không thể cập nhật mode "${MODE_LABELS[mode] || mode}" cho ${target.username || uid}.`,
          kind: 'error',
        }
      }
      renderDashboard()
    })

    root.addEventListener('input', (e) => {
      if (e.target.matches('[data-search]')) {
        searchQuery = e.target.value
        updateFilteredTableDom()
      }
    })

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return
      if (pendingConfirm && !confirmBusy) {
        pendingConfirm = null
        renderDashboard()
        return
      }
      if (editingBillingId) {
        editingBillingId = null
        renderDashboard()
      }
    })
  }

  bindEvents()
  const activeAuthUser = user || (await store.auth?.getCurrentAuthUser?.().catch(() => null))
  const isGoogleAuth = (activeAuthUser?.providerData || []).some((p) => p?.providerId === 'google.com')
  const verified =
    isGoogleAuth &&
    (preVerified
      ? true
      : await withTimeout(store.admin.checkIsServerAdmin(), 6000, 'Quá thời gian xác thực quyền Admin.').catch(() => false))
  if (!verified) {
    renderAccessDenied()
    return
  }
  await enterDashboard()
}
