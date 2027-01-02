// ES Module feature: circle (Menu cá nhân, liên kết hai chiều theo ngăn & tìm tài khoản bằng Gmail/tên đăng nhập).
import { escapeHtml, sanitizeUrl } from '../../core/dom.js'

export function init(context) {
  const MemoryStore = context.storage
  const get = (name) => context.getFeature(name) || {}
  const authSession = () => context.state?.currentUser || context.getFeature('auth')?.getSession?.() || null
  const st = new Proxy({}, {
    get(_, k) {
      const s = context.getService('appState')
      return s ? s[k] : undefined
    },
  })
  const CATEGORY_MAP = new Proxy({}, { get: (_, k) => (get('projects').CATEGORY_MAP || {})[k] })
  const SHARED_SCOPES = ['couple', 'family', 'friends', 'pets']
  const MAX_VISIBLE_TIMERS = 1
  const TIMER_STYLES = new Proxy([], { get: (_, k) => { const a = get('themes').TIMER_STYLES || []; const v = a[k]; return typeof v === 'function' ? v.bind(a) : v } })
  const PARTICLE_TYPES = new Proxy([], { get: (_, k) => { const a = get('themes').PARTICLE_TYPES || []; const v = a[k]; return typeof v === 'function' ? v.bind(a) : v } })
  const getActiveThemeId = (...a) => get('themes').getActiveThemeId(...a)
  const getThemeDef = (...a) => get('themes').getThemeDef(...a)
  const getParticleTypeDef = (...a) => get('themes').getParticleTypeDef(...a)
  const toLocalDatetimeInput = (...a) => get('themes').toLocalDatetimeInput(...a)
  const getTimerParts = (...a) => get('themes').getTimerParts(...a)
  const renderClockUnits = (...a) => get('themes').renderClockUnits(...a)
  const formatTimerTargetDate = (...a) => get('themes').formatTimerTargetDate(...a)
  const lettering = (t) => context.callFeature('letters', 'lettering', (x) => escapeHtml(x), t)
  const getAccessibleAlbums = () => st.getAccessibleAlbums()
  const getActivePrefs = () => st.getActivePrefs()
  const getActiveSortOrder = () => st.getActiveSortOrder()
  const num = (n) => st.num(n)
  const grid = '<svg width="17" height="17" viewBox="0 0 17 17" fill="currentColor" aria-hidden="true"><path d="M0 0h7v7H0zM10 0h7v7h-7zM0 10h7v7H0zM10 10h7v7h-7z"/></svg>'
  const jump = '<span class="up"></span>'

// Liên kết thành viên theo từng ngăn độc lập (Bản thân riêng tư · Cặp đôi · Gia đình · Bạn thân).

function getMemberById(id) {
  return (
    st.members.find((m) => m.id === id) ||
    st.members[0] || { id: 'guest-trial', code: 'B', name: 'Bạn', role: 'Khách' }
  )
}

function getMemberDisplay(id) {
  const m = getMemberById(id)
  return `${m.name} (${m.code})`
}

function getScopeMembersLinked(scope, memberId) {
  if (!SHARED_SCOPES.includes(scope)) return []
  return st.members.filter(
    (m) => m.id !== memberId && MemoryStore.areLinked(st.memberLinks, scope, memberId, m.id),
  )
}

function getScopeLabel(scope) {
  return CATEGORY_MAP[scope] || scope
}

function renderTopMenuDrawerContent() {
  const active = getMemberById(st.activeMemberId)
  const accessible = getAccessibleAlbums()
  const mineCount = accessible.filter((a) => a.ownerId === active.id).length
  const sharedCount = accessible.filter((a) => a.ownerId !== active.id).length
  const hiddenCount = accessible.filter((a) =>
    MemoryStore.isAlbumHiddenForMember(a.id, active.id, st.hiddenMap),
  ).length

  const themeId = getActiveThemeId(active.id, st.themesMap)
  const activeTheme = getThemeDef(themeId)
  const prefs = getActivePrefs()
  const hasAudio = Boolean(st.activeAudioRec && (st.activeAudioRec.blob || st.activeAudioRec.dataUrl))
  const trackName = st.activeAudioRec?.name || prefs.audioName || 'Nhạc nền đã chọn'
  const volumePct = Math.round(Math.max(0, Math.min(1, Number(prefs.audioVolume ?? 0.6))) * 100)
  const overlayPct = Math.round(Math.max(0, Math.min(0.85, Number(prefs.bgOverlay ?? 0.48))) * 100)
  const blurPx = Math.round(Math.max(0, Math.min(16, Number(prefs.bgBlur ?? 0))))
  const scalePct = Math.round(Math.max(85, Math.min(115, Number(prefs.titleScale ?? 100))))
  const particlesEnabled = prefs.particlesEnabled === true
  const particleType = prefs.particleType || 'petals'
  const activeParticle = getParticleTypeDef(particleType)
  const particleDensity = Math.round(Math.max(15, Math.min(100, Number(prefs.particleDensity ?? 45))))

  const normalizeHex = (val, fallback) =>
    /^#[0-9a-fA-F]{6}$/.test(String(val || '').trim()) ? String(val).trim() : fallback
  const surfacePicker = normalizeHex(prefs.customSurface, activeTheme.surface || '#000000')
  const colorPicker = normalizeHex(prefs.customColor, activeTheme.color || '#ffffff')

  const quickBgChoices = accessible.filter((a) => a.cover).slice(0, 4)
  const activeCat = st.page === 'index' ? st.indexFilter : st.homeFilter
  const catNames = {
    all: 'Tất cả',
    solo: 'Bản thân',
    family: 'Gia đình',
    friends: 'Bạn bè',
    couple: 'Cặp đôi',
    pets: 'Thú cưng',
  }
  const activeCatLabel = `${catNames[activeCat] || 'Tất cả'} · ${st.projects.length}`
  const timers = Array.isArray(prefs.timers) ? prefs.timers : []
  const activeTimerCount = timers.filter((t) => t && t.enabled !== false).length
  const audioSummary = st.isAudioPlaying ? 'Đang phát' : hasAudio ? 'Tạm dừng' : 'Chưa có'
  const particleSummary = particlesEnabled ? activeParticle.name : 'Đang tắt'
  const bgSummary = st.activeBgDataUrl
    ? 'Đang dùng ảnh riêng'
    : st.defaultBgHidden
      ? 'Đã ẩn ảnh bìa'
      : 'Ảnh bìa mặc định'
  const hasCustomColor =
    /^#[0-9a-fA-F]{6}$/.test(String(prefs.customColor || '').trim()) ||
    /^#[0-9a-fA-F]{6}$/.test(String(prefs.customSurface || '').trim())
  const appearanceSummary = hasCustomColor ? 'Đã tùy chỉnh' : activeTheme.name
  const openSet =
    st.openMenuSections instanceof Set
      ? st.openMenuSections
      : Array.isArray(st.openMenuSections)
        ? new Set(st.openMenuSections)
        : typeof st.openMenuSection === 'string' && st.openMenuSection
          ? new Set([st.openMenuSection])
          : new Set()

  const accordion = (key, title, summary, ariaLabel, bodyHtml) => {
    const isOpen = openSet.has(key)
    return `<section class="menu-acc${isOpen ? ' is-open' : ''}" aria-label="${escapeHtml(ariaLabel)}" data-menu-acc="${escapeHtml(key)}">
      <button type="button" class="menu-acc-trigger" data-menu-accordion="${escapeHtml(key)}" aria-expanded="${isOpen}" aria-controls="menu-panel-${escapeHtml(key)}">
        <span class="menu-acc-title">${escapeHtml(title)}</span>
        <span class="menu-acc-meta">
          <span class="menu-acc-summary">${escapeHtml(summary)}</span>
          <span class="menu-acc-chevron" aria-hidden="true"></span>
        </span>
      </button>
      <div class="menu-acc-panel" id="menu-panel-${escapeHtml(key)}" ${isOpen ? '' : 'inert'}>
        <div class="menu-acc-inner">
          ${bodyHtml}
        </div>
      </div>
    </section>`
  }

  const categoriesBody = `<div class="menu-member-grid" role="group" aria-label="Chọn mục kỷ niệm">
      ${[
        ['all', 'Tất cả'],
        ['solo', 'Bản thân'],
        ['family', 'Gia đình'],
        ['friends', 'Bạn bè'],
        ['couple', 'Cặp đôi'],
        ['pets', 'Thú cưng'],
      ]
        .map(([catKey, catLabel]) => {
          const cnt =
            catKey === 'all'
              ? st.projects.length
              : st.projects.filter((p) => p.category === catKey).length
          const isSelected = activeCat === catKey
          return `<button type="button" class="menu-member-btn" data-menu-cat="${catKey}" aria-pressed="${isSelected}">
            <span>${catLabel}</span>
            <span class="menu-cat-count">${cnt}</span>
          </button>`
        })
        .join('')}
    </div>
    <div class="menu-sort-row" role="group" aria-label="Sắp xếp theo thời gian">
      <span>Sắp xếp:</span>
      <div class="menu-sort-btns">
        <button type="button" data-set-sort="newest" aria-pressed="${getActiveSortOrder() === 'newest'}">Mới → Cũ</button>
        <button type="button" data-set-sort="oldest" aria-pressed="${getActiveSortOrder() === 'oldest'}">Cũ → Mới</button>
      </div>
    </div>
    ${
      hiddenCount > 0
        ? `<div class="menu-member-stats">
            <button type="button" class="menu-link-btn" data-toggle-hidden-panel>${hiddenCount} bài đang ẩn</button>
          </div>`
        : ''
    }
    <a href="#circle" class="menu-link-btn">Vòng tròn liên kết &amp; quyền chia sẻ →</a>`

  const timerStyle = prefs.timerStyle || 'flip'
  const editingTimer = st.editingTimerId
    ? timers.find((t) => t.id === st.editingTimerId) || null
    : null
  const defaultTarget = editingTimer?.targetAt || toLocalDatetimeInput(Date.now() + 5 * 86400000)
  const nowMs = Date.now()
  const timersBody = `<div class="menu-timer-quota">
      <span>Ngoài trang: <strong>${activeTimerCount > 0 ? '1 ngày đã chọn' : 'Chưa chọn'}</strong></span>
    </div>
    <div class="menu-style-grid" role="group" aria-label="Chọn kiểu hiển thị đồng hồ">
      ${TIMER_STYLES.map(
        (s) => `<button type="button" class="menu-style-btn" data-pick-timer-style="${escapeHtml(s.id)}" aria-pressed="${s.id === timerStyle}">
          <strong>${escapeHtml(s.name)}</strong>
          <small>${escapeHtml(s.desc)}</small>
        </button>`,
      ).join('')}
    </div>
    ${
      timers.length
        ? `<div class="menu-timer-list">
            ${timers
              .map((t) => {
                const info = getTimerParts(t, nowMs)
                const isOn = t.enabled !== false
                return `<div class="menu-timer-card${isOn ? '' : ' is-off'}">
                  <div class="menu-timer-top">
                    <div class="menu-timer-title">
                      <span class="menu-timer-mode${t.mode === 'up' ? ' is-up' : ''}">${info.modeLabel}</span>
                      <strong title="${escapeHtml(t.label)}">${escapeHtml(t.label)}</strong>
                    </div>
                    <label class="menu-switch" title="Chọn hiển thị ngày này ngoài trang">
                      <input type="checkbox" data-timer-toggle="${escapeHtml(t.id)}" ${isOn ? 'checked' : ''} />
                      <span>${isOn ? 'Đang chọn' : 'Chọn hiện'}</span>
                    </label>
                  </div>
                  <div class="menu-timer-readout">
                    ${renderClockUnits(t.id, info, timerStyle, 'menu')}
                    <span data-timer-sub="${escapeHtml(t.id)}">${escapeHtml(info.sub)}</span>
                  </div>
                  <div class="menu-timer-meta">Mốc: ${escapeHtml(formatTimerTargetDate(t.targetAt))}</div>
                  <div class="menu-timer-actions">
                    <div class="menu-btn-row">
                      <button type="button" class="menu-timer-mini" data-timer-edit="${escapeHtml(t.id)}">Sửa</button>
                      <button type="button" class="menu-timer-mini" data-timer-delete="${escapeHtml(t.id)}">Xóa</button>
                    </div>
                  </div>
                </div>`
              })
              .join('')}
          </div>`
        : `<p class="menu-hint">Chưa có đồng hồ nào. Lưu nhiều mốc tại đây và chọn 1 mốc hiện ngoài trang.</p>`
    }
    <p class="menu-timer-status" role="status" data-timer-list-status>${escapeHtml(st.timerNotice)}</p>
    <div class="menu-timer-presets">
      <button type="button" class="menu-timer-mini" data-timer-preset="love">+ Mẫu: Ngày quen nhau</button>
      <button type="button" class="menu-timer-mini" data-timer-preset="meet">+ Mẫu: 5 ngày nữa gặp nhau</button>
    </div>
    <form class="menu-timer-form" data-timer-form>
      <label>
        <span>Tên mốc thời gian</span>
        <input name="label" required maxlength="50" value="${escapeHtml(editingTimer?.label || '')}" placeholder="Ví dụ: Ngày quen nhau, Hẹn gặp lại..." />
      </label>
      <label>
        <span>Chế độ đồng hồ</span>
        <select name="mode">
          <option value="up" ${editingTimer?.mode === 'up' ? 'selected' : ''}>Đếm tới (từ mốc đã qua)</option>
          <option value="down" ${!editingTimer || editingTimer.mode === 'down' ? 'selected' : ''}>Đếm ngược (đến mốc sắp tới)</option>
        </select>
      </label>
      <label>
        <span>Ngày &amp; giờ mốc</span>
        <input type="datetime-local" name="targetAt" required value="${escapeHtml(defaultTarget)}" />
      </label>
      <div class="menu-btn-row">
        <button type="submit" class="menu-btn-solid">${editingTimer ? 'Lưu thay đổi' : 'Thêm đồng hồ'}</button>
        ${editingTimer ? `<button type="button" class="menu-btn-outline" data-timer-cancel-edit>Hủy</button>` : ''}
      </div>
      <p class="menu-timer-status" role="status" data-timer-status></p>
    </form>`

  const audioBody = `<div class="menu-btn-row">
      <label class="menu-file-label">
        ${hasAudio ? 'Đổi tệp nhạc' : 'Chọn tệp nhạc'}
        <input type="file" accept="audio/*" data-audio-upload hidden />
      </label>
    </div>
    ${
      hasAudio
        ? `<div class="menu-track-box">
            <div class="menu-track-name" title="${escapeHtml(trackName)}">♪ ${escapeHtml(trackName)}</div>
            <div class="menu-btn-row">
              <button type="button" class="menu-btn-solid" data-audio-toggle>${st.isAudioPlaying ? 'Tạm dừng' : 'Phát nhạc'}</button>
              <button type="button" class="menu-btn-outline" data-audio-clear>Xóa nhạc</button>
            </div>
            <label class="menu-slider-row">
              <span>Âm lượng</span>
              <input type="range" min="0" max="100" value="${volumePct}" data-pref-range="audioVolume" />
              <span data-pref-val="audioVolume">${volumePct}%</span>
            </label>
            <label class="menu-check-row">
              <input type="checkbox" data-audio-loop ${prefs.audioLoop !== false ? 'checked' : ''} />
              <span>Tự động lặp lại bài nhạc</span>
            </label>
          </div>`
        : `<p class="menu-hint">Chọn tệp MP3, WAV, M4A hoặc OGG lưu riêng cho trang ${escapeHtml(active.name)}.</p>`
    }`

  const particlesBody = `<div class="menu-btn-row">
      <button
        type="button"
        class="${particlesEnabled ? 'menu-btn-solid' : 'menu-btn-outline'}"
        data-toggle-particles
        aria-pressed="${particlesEnabled}"
      >${particlesEnabled ? 'Tắt hiệu ứng' : 'Bật hiệu ứng'}</button>
    </div>
    <div class="menu-particle-grid" role="group" aria-label="Chọn loại hạt bay">
      ${PARTICLE_TYPES.map((p) => {
        const selected = p.id === particleType && particlesEnabled
        return `<button type="button" class="menu-particle-btn${selected ? ' is-active' : ''}" data-pick-particle="${escapeHtml(p.id)}" aria-pressed="${selected}">
          <strong>${escapeHtml(p.name)}</strong>
          <small>${escapeHtml(p.desc)}</small>
        </button>`
      }).join('')}
    </div>
    ${
      particlesEnabled
        ? `<label class="menu-slider-row">
             <span>Mật độ hạt</span>
             <input type="range" min="15" max="100" value="${particleDensity}" data-pref-range="particleDensity" />
             <span data-pref-val="particleDensity">${particleDensity}%</span>
           </label>`
        : `<p class="menu-hint">Chọn một kiểu hạt bay để tạo không khí nhẹ nhàng trên trang của ${escapeHtml(active.name)}.</p>`
    }`

  const bgBody = `<div class="menu-btn-row">
      <label class="menu-file-label">
        ${st.activeBgDataUrl ? 'Đổi ảnh nền' : 'Tải ảnh nền riêng'}
        <input type="file" accept="image/*" data-bg-upload hidden />
      </label>
      ${
        st.activeBgDataUrl
          ? `<button type="button" class="menu-btn-outline" data-bg-clear>Gỡ ảnh nền</button>`
          : `<button type="button" class="menu-btn-outline" data-toggle-default-bg>${st.defaultBgHidden ? 'Hiện ảnh bìa mặc định' : 'Ẩn ảnh bìa (nền tối giản)'}</button>`
      }
    </div>
    ${
      st.activeBgDataUrl
        ? `<img class="menu-bg-preview" src="${escapeHtml(sanitizeUrl(st.activeBgDataUrl))}" alt="Xem trước ảnh nền" />
           <label class="menu-slider-row">
             <span>Độ tối phủ nền</span>
             <input type="range" min="0" max="85" value="${overlayPct}" data-pref-range="bgOverlay" />
             <span data-pref-val="bgOverlay">${overlayPct}%</span>
           </label>
           <label class="menu-slider-row">
             <span>Độ mờ ảnh nền</span>
             <input type="range" min="0" max="16" value="${blurPx}" data-pref-range="bgBlur" />
             <span data-pref-val="bgBlur">${blurPx}px</span>
           </label>`
        : ''
    }
    ${
      quickBgChoices.length
        ? `<p class="menu-hint">Hoặc chọn nhanh từ ảnh kỷ niệm:</p>
           <div class="menu-bg-strip">
             ${quickBgChoices
               .map(
                 (a) => `<button type="button" data-pick-bg-src="${escapeHtml(sanitizeUrl(a.cover))}" title="Dùng ảnh bìa ${escapeHtml(a.title)}" aria-label="Dùng ảnh ${escapeHtml(a.title)} làm nền">
                   <img src="${escapeHtml(sanitizeUrl(a.cover))}" alt="" />
                 </button>`,
               )
               .join('')}
           </div>`
        : ''
    }
    <p class="menu-hint">Khi đổi ảnh nền, màu chữ sẽ tự chọn mặc định hài hòa để dễ đọc; bạn vẫn chỉnh lại tùy thích ở mục Màu sắc &amp; Giao diện.</p>`

  const appearanceBody = `<div class="menu-color-grid">
      <label class="menu-color-field">
        <span>Màu nền tùy chỉnh</span>
        <input type="color" value="${escapeHtml(surfacePicker)}" data-pref-color="customSurface" />
      </label>
      <label class="menu-color-field">
        <span>Màu chữ tùy chỉnh</span>
        <input type="color" value="${escapeHtml(colorPicker)}" data-pref-color="customColor" />
      </label>
    </div>
    <label class="menu-slider-row">
      <span>Cỡ tiêu đề</span>
      <input type="range" min="85" max="115" value="${scalePct}" data-pref-range="titleScale" />
      <span data-pref-val="titleScale">${scalePct}%</span>
    </label>
    <div class="menu-btn-row">
      <button type="button" class="menu-btn-outline" data-reset-appearance>Đặt lại mặc định</button>
    </div>
    <p class="menu-hint">Thiết lập được lưu riêng cho trang ${escapeHtml(active.name)}.</p>`

  return `<div class="top-menu-head">
      <h2>Menu</h2>
      <button type="button" class="top-menu-close" data-close-top-menu aria-label="Đóng menu" title="Đóng"><span class="menu-close-x" aria-hidden="true"><i></i><i></i></span></button>
    </div>
    <div class="top-menu-body">
      <section class="menu-section menu-section-nav" aria-label="Lối tắt khác">
        <div class="menu-section-head">
          <h3>Lối tắt</h3>
          <span>${escapeHtml(active.name)}</span>
        </div>
        <div class="menu-nav-grid" role="navigation" aria-label="Lối tắt khác">
          <a href="#circle" class="menu-nav-link"${st.page === 'circle' ? ' aria-current="page"' : ''}>Vòng tròn liên kết</a>
          <a href="#index" class="menu-nav-link"${st.page === 'index' ? ' aria-current="page"' : ''}>Mục lục &amp; Tìm kiếm</a>
          <a href="#about" class="menu-nav-link"${st.page === 'about' ? ' aria-current="page"' : ''}>Câu chuyện Lưu Kỷ Niệm</a>
          <a href="#contact" class="menu-nav-link"${st.page === 'contact' ? ' aria-current="page"' : ''}>Lưu bút</a>
          ${
            st.sampleMode
              ? '<button type="button" class="menu-nav-link" data-exit-sample aria-pressed="true">Thoát trang mẫu</button>'
              : st.hasUserAlbums
                ? '<button type="button" class="menu-nav-link" data-enter-sample aria-pressed="false">Xem trang mẫu</button>'
                : ''
          }
        </div>
      </section>

      <section class="menu-section menu-section-account" aria-label="Tài khoản">
        <div class="menu-section-head">
          <h3>Tài khoản</h3>
          <span>${
            authSession()
              ? escapeHtml(authSession()?.gmailVerified ? 'Đã liên kết Gmail' : 'Chưa gắn Gmail')
              : 'Đang dùng thử'
          }</span>
        </div>
        ${
          authSession()
            ? `<div class="menu-account-card">
                <div class="menu-account-head">
                  <span class="menu-account-avatar" aria-hidden="true">${
                    authSession()?.avatarUrl && sanitizeUrl(authSession().avatarUrl)
                      ? `<img src="${escapeHtml(sanitizeUrl(authSession().avatarUrl))}" alt="" />`
                      : escapeHtml((authSession()?.displayName || active.name || 'B').trim().charAt(0).toUpperCase())
                  }</span>
                  <div class="menu-account-info">
                    <strong>${escapeHtml(authSession()?.displayName || active.name)}</strong>
                    <small>${escapeHtml(authSession()?.linkedGmail || authSession()?.username || 'Chưa liên kết Gmail')}</small>
                  </div>
                </div>
                <div class="menu-btn-row">
                  ${
                    authSession()?.authProvider === 'google' &&
                    (MemoryStore.admin?.isAdminSession?.() === true || context.state?.isServerAdmin === true)
                      ? '<button type="button" class="menu-btn-solid" data-open-admin>Quản trị hệ thống</button>'
                      : ''
                  }
                  <button type="button" class="menu-btn-solid" data-open-account>Thông tin &amp; Cài đặt</button>
                  ${authSession()?.gmailVerified ? '' : '<button type="button" class="menu-btn-outline" data-auth-open-link>Liên kết Gmail</button>'}
                  <button type="button" class="menu-btn-outline" data-auth-signout>Đăng xuất</button>
                </div>
              </div>`
            : `<div class="menu-account-card">
                <div class="menu-account-info">
                  <strong>Chế độ dùng thử trên trình duyệt</strong>
                  <small>Bạn đang trải nghiệm thử màu sắc, nhạc nền &amp; hiệu ứng. Đăng ký miễn phí để lưu vĩnh viễn.</small>
                </div>
                <div class="menu-btn-row" style="margin-top:8px">
                  <button type="button" class="menu-btn-solid" data-open-auth="register">Đăng ký miễn phí</button>
                  <button type="button" class="menu-btn-outline" data-open-auth="login">Đăng nhập</button>
                </div>
              </div>`
        }
      </section>
      ${
        context.getFeature('legal')?.isBillingEnabled?.() === true
          ? `<button type="button" class="menu-upgrade-btn" data-open-plans>
              <span>
                <strong>Nâng cấp gói dịch vụ</strong>
                <small>Xem bảng giá 3 gói &amp; thông tin kích hoạt</small>
              </span>
              <span class="menu-upgrade-pill">BẢNG GIÁ</span>
            </button>`
          : ''
      }
      ${(() => {
        const schemePref = st.colorSchemePref || 'dark'
        const schemeSummary =
          schemePref === 'light' ? 'Sáng' : schemePref === 'system' ? 'Theo trình duyệt' : 'Tối'
        const schemeBody = `<div class="menu-scheme-grid" role="group" aria-label="Chọn giao diện hiển thị">
            <button type="button" class="menu-scheme-btn" data-color-scheme-pick="dark" aria-pressed="${schemePref === 'dark'}">
              <strong>Tối</strong>
              <small>Mặc định</small>
            </button>
            <button type="button" class="menu-scheme-btn" data-color-scheme-pick="light" aria-pressed="${schemePref === 'light'}">
              <strong>Sáng</strong>
              <small>Thanh lịch</small>
            </button>
            <button type="button" class="menu-scheme-btn" data-color-scheme-pick="system" aria-pressed="${schemePref === 'system'}">
              <strong>Theo trình duyệt</strong>
              <small>Tự động</small>
            </button>
          </div>
          <p class="menu-hint">Đồng bộ xuyên suốt mọi trang (Trang chủ, Mục lục, Đăng ảnh, Liên kết) và lưu lại cho lần truy cập sau.</p>`
        return `<div class="menu-acc-group">
          ${accordion('colorScheme', 'Giao diện hiển thị', schemeSummary, 'Chọn giao diện hiển thị', schemeBody)}
          ${accordion('categories', 'Mục kỷ niệm', activeCatLabel, 'Các mục kỷ niệm', categoriesBody)}
          ${accordion('timers', 'Đồng hồ mốc', activeTimerCount > 0 ? 'Đang hiện 1 mốc' : 'Chưa chọn', 'Đồng hồ mốc thời gian', timersBody)}
          ${accordion('audio', 'Nhạc nền', audioSummary, 'Nhạc nền', audioBody)}
          ${accordion('particles', 'Hiệu ứng hạt bay', particleSummary, 'Hiệu ứng hạt bay', particlesBody)}
          ${accordion('background', 'Ảnh nền', bgSummary, 'Thay ảnh nền', bgBody)}
          ${accordion('appearance', 'Màu sắc & Cỡ chữ', appearanceSummary, 'Sửa giao diện', appearanceBody)}
        </div>`
      })()}
    </div>`
}

function renderCirclePage() {
  const active = getMemberById(st.activeMemberId)
  const others = st.members.filter((m) => m.id !== active.id)
  const scope = SHARED_SCOPES.includes(st.circleScope) ? st.circleScope : 'couple'
  const scopeLabel = getScopeLabel(scope)
  const activeTab = ['friends', 'mine', 'shared'].includes(st.circleTab) ? st.circleTab : 'friends'
  const isCloudUser = Boolean(authSession()?.isCloud)
  const myAlbums = st.allAlbums.filter((a) => a.ownerId === active.id)
  const sharedToMe = st.allAlbums.filter(
    (a) => a.ownerId !== active.id && MemoryStore.canMemberAccessAlbum(a, active.id, st.memberLinks),
  )
  const pendingIncoming = st.memberLinks.filter(
    (l) =>
      l.status === 'pending' &&
      l.requestedBy !== active.id &&
      (l.a === active.id || l.b === active.id),
  )

  const localMembersSection = `<div class="circle-section-head">
        <h2>Trang thành viên</h2>
        <span class="folio">Đang xem trang của ${escapeHtml(active.name)} (${escapeHtml(active.code)})</span>
      </div>
      <div class="member-grid">
        ${st.members
          .map((m) => {
            const isActive = m.id === active.id
            const owned = st.allAlbums.filter((a) => a.ownerId === m.id).length
            const shared = st.allAlbums.filter(
              (a) => a.ownerId !== m.id && MemoryStore.canMemberAccessAlbum(a, m.id, st.memberLinks),
            ).length
            const scopeBadges = SHARED_SCOPES.map((sc) => {
              const cnt = st.members.filter(
                (o) => o.id !== m.id && MemoryStore.areLinked(st.memberLinks, sc, m.id, o.id),
              ).length
              return cnt > 0 ? `${getScopeLabel(sc)}: ${cnt}` : null
            })
              .filter(Boolean)
              .join(' · ')
            const memberTheme = getThemeDef(getActiveThemeId(m.id, st.themesMap))
            return `<div class="member-card${isActive ? ' is-active' : ''}">
              <div class="member-card-top">
                <span class="member-code" style="background:${escapeHtml(m.accent || '#141210')};">${escapeHtml(m.code)}</span>
                <span class="folio">${escapeHtml(m.role)}</span>
              </div>
              <h3>${escapeHtml(m.name)}</h3>
              <p class="member-counts">${owned} câu chuyện riêng · ${shared} được chia sẻ</p>
              <p class="member-counts">${escapeHtml(scopeBadges || 'Chưa liên kết ngăn nào')}</p>
              <p class="member-theme-badge">Giao diện: ${escapeHtml(memberTheme.name)}</p>
              <button type="button" class="member-switch-btn" data-switch-member="${escapeHtml(m.id)}" ${isActive ? 'aria-pressed="true"' : ''}>
                ${isActive ? 'Đang xem trang này' : `Chuyển sang trang ${escapeHtml(m.name)}`}
              </button>
            </div>`
          })
          .join('')}
      </div>
      ${
        st.sampleMode
          ? ''
          : `<form class="add-member-form" data-add-member-form>
        <input name="name" required maxlength="40" placeholder="Tên thành viên mới (ví dụ: Lan, Mẹ, Minh)" aria-label="Tên thành viên mới" />
        <input name="code" maxlength="2" placeholder="Ký hiệu (L)" aria-label="Ký hiệu viết tắt" />
        <select name="role" aria-label="Vai trò">
          <option>Người yêu</option>
          <option>Gia đình</option>
          <option>Bạn thân</option>
          <option>Chủ trang</option>
        </select>
        <button type="submit">+ Thêm thành viên</button>
        <span class="studio-status" role="status" data-member-status></span>
      </form>`
      }`

  const linkedOrPendingRows = others.filter((other) => {
    const link = MemoryStore.getLinkBetween(st.memberLinks, scope, active.id, other.id)
    return Boolean(link && (link.status === 'accepted' || link.status === 'pending'))
  })

  const friendsPanel = `${
    pendingIncoming.length
      ? `<div class="circle-section">
          <div class="circle-section-head">
            <h2>Lời mời liên kết chờ ${escapeHtml(active.name)} đồng ý</h2>
          </div>
          <div class="circle-rows">
            ${pendingIncoming
              .map((l) => {
                const sender = getMemberById(l.requestedBy)
                return `<div class="circle-row">
                  <div>
                    <strong>${escapeHtml(sender.name)} (${escapeHtml(sender.code)}) · Ngăn ${escapeHtml(getScopeLabel(l.scope))}</strong>
                    <span class="circle-sub">muốn kết nối riêng trong mục <strong>${escapeHtml(getScopeLabel(l.scope))}</strong> cùng ${escapeHtml(active.name)} (các mục khác vẫn giữ kín)</span>
                  </div>
                  <div class="circle-row-btns">
                    <button type="button" class="action-solid" data-accept-link="${escapeHtml(l.id)}">Đồng ý</button>
                    <button type="button" class="action-outline" data-remove-link="${escapeHtml(l.id)}">Từ chối</button>
                  </div>
                </div>`
              })
              .join('')}
          </div>
        </div>`
      : ''
  }

  <div class="circle-section">
    <div class="circle-section-head">
      <h2>Kết nối theo từng ngăn của ${escapeHtml(active.name)}</h2>
      <span class="folio">Độc lập từng ngăn</span>
    </div>

    <div class="circle-scope-tabs" role="group" aria-label="Chọn ngăn muốn quản lý liên kết">
      ${SHARED_SCOPES.map((sc) => {
        const cnt = getScopeMembersLinked(sc, active.id).length
        return `<button type="button" data-circle-scope="${sc}" aria-pressed="${scope === sc}">
          ${escapeHtml(getScopeLabel(sc))} (${cnt})
        </button>`
      }).join('')}
    </div>

    ${
      st.sampleMode
        ? `<p class="solo-lock-note">Đang xem dữ liệu liên kết mẫu của <strong>Minh Anh</strong> (chỉ đọc). Bạn có thể chuyển đổi góc nhìn ở phía dưới để xem cách mỗi vòng chỉ thấy đúng ngăn đã kết nối.</p>`
        : `<form class="add-member-form link-identifier-form" data-link-identifier-form>
      <input name="identifier" required maxlength="120" placeholder="Nhập Gmail (vd: ten@gmail.com) hoặc tên đăng nhập để mời" aria-label="Gmail hoặc tên đăng nhập cần liên kết" />
      <input type="hidden" name="scope" value="${escapeHtml(scope)}" />
      <button type="submit" class="action-solid">Tìm &amp; Mời vào ${escapeHtml(scopeLabel)}</button>
      <span class="studio-status" role="status" data-link-id-status></span>
    </form>`
    }
    <p class="solo-lock-note">Ngăn <strong>Bản thân</strong> luôn giữ kín — chỉ một mình ${escapeHtml(active.name)} xem được, không kết nối với bất kỳ ai.</p>

    ${
      linkedOrPendingRows.length
        ? `<div class="circle-rows">
            ${linkedOrPendingRows
              .map((other) => {
                const link = MemoryStore.getLinkBetween(st.memberLinks, scope, active.id, other.id)
                const theirSharedInScope = st.allAlbums.filter(
                  (a) =>
                    a.ownerId === other.id &&
                    a.category === scope &&
                    MemoryStore.canMemberAccessAlbum(a, active.id, st.memberLinks),
                ).length
                let stateText = `Đang chờ xác nhận trong ngăn ${scopeLabel}`
                let actions = ''
                if (link?.status === 'accepted') {
                  stateText = `Đã kết nối ${scopeLabel} · thấy ${theirSharedInScope} câu chuyện trong ngăn này`
                  actions = st.sampleMode
                    ? '<span class="scope-lock-tag">Liên kết mẫu</span>'
                    : `<button type="button" class="action-outline" data-remove-link="${escapeHtml(link.id)}">Hủy kết nối ${escapeHtml(scopeLabel)}</button>`
                } else if (link?.status === 'pending' && link.requestedBy === active.id) {
                  stateText = `Đã gửi lời mời ngăn ${scopeLabel} · đang chờ đồng ý`
                  actions = st.sampleMode
                    ? ''
                    : `<button type="button" class="action-outline" data-remove-link="${escapeHtml(link.id)}">Thu hồi</button>`
                } else if (link?.status === 'pending') {
                  stateText = `Đang mời bạn kết nối trong ngăn ${scopeLabel}`
                  actions = st.sampleMode
                    ? ''
                    : `<button type="button" class="action-solid" data-accept-link="${escapeHtml(link.id)}">Đồng ý</button><button type="button" class="action-outline" data-remove-link="${escapeHtml(link.id)}">Từ chối</button>`
                }
                return `<div class="circle-row">
                  <div>
                    <strong>${escapeHtml(other.name)} (${escapeHtml(other.code)})</strong>
                    <span class="circle-sub">${escapeHtml(other.role)} · ${escapeHtml(stateText)}</span>
                  </div>
                  <div class="circle-row-btns">${actions}</div>
                </div>`
              })
              .join('')}
          </div>`
        : `<p class="copy">Bạn chưa kết nối với ai trong ngăn <strong>${escapeHtml(scopeLabel)}</strong>.${st.sampleMode ? '' : ' Nhập Gmail hoặc tên đăng nhập ở ô phía trên để gửi lời mời.'}</p>`
    }
  </div>

  ${(!st.sampleMode && isCloudUser) || !st.members.length ? '' : `<div class="circle-section">${localMembersSection}</div>`}`

  const minePanel = `<div class="circle-section">
    <div class="circle-section-head">
      <h2>Quyền bài viết của ${escapeHtml(active.name)}</h2>
      <span class="folio">${myAlbums.length} câu chuyện sở hữu</span>
    </div>
    ${
      myAlbums.length
        ? `<div class="circle-rows">
            ${myAlbums
              .map((a) => {
                const isSolo = a.category === 'solo'
                const catName = getScopeLabel(a.category)
                const allowed = Array.isArray(a.allowedMembers) ? a.allowedMembers : []
                const linkedInScope = getScopeMembersLinked(a.category, active.id)
                const billingOn = context.getFeature('legal')?.isBillingEnabled?.() === true
                const unlocked = a.isPaid === true || !billingOn
                return `<div class="perm-row">
                  <div class="perm-row-head">
                    <a href="#case/${escapeHtml(a.id)}" class="perm-title">
                      <img src="${escapeHtml(sanitizeUrl(a.cover))}" alt="" />
                      <div>
                        <strong>${escapeHtml(a.title)}</strong>
                        <span class="circle-sub">Ngăn ${escapeHtml(catName)} · ${escapeHtml(a.year)}${
                          !isSolo
                            ? ` · <em class="circle-plan-tag${unlocked ? ' is-paid' : ''}">${a.isPaid === true ? 'Đã mở khóa' : billingOn ? 'Dùng thử' : 'Đang mở VIP miễn phí'}</em>`
                            : ''
                        }</span>
                      </div>
                    </a>
                    <div class="perm-controls">
                      ${
                        isSolo
                          ? `<span class="scope-lock-tag">Luôn riêng tư (chỉ mình ${escapeHtml(active.code)})</span>`
                          : st.sampleMode
                            ? `<span class="scope-lock-tag">${a.shareMode === 'private' ? 'Chỉ mình tôi' : `Chia sẻ trong ngăn ${escapeHtml(catName)}`}</span>`
                            : `<select data-quick-share="${escapeHtml(a.id)}" aria-label="Quyền chia sẻ cho ${escapeHtml(a.title)}">
                                <option value="private" ${a.shareMode === 'private' ? 'selected' : ''}>Chỉ mình tôi xem</option>
                                <option value="linked" ${a.shareMode === 'linked' ? 'selected' : ''}>Mọi người trong ngăn ${escapeHtml(catName)}</option>
                                <option value="selected" ${a.shareMode === 'selected' ? 'selected' : ''}>Chọn vài người (${escapeHtml(catName)})</option>
                              </select>
                              <button type="button" class="action-outline circle-share-mini" data-open-share="${escapeHtml(a.id)}">
                                ${unlocked ? 'Chia sẻ & QR' : 'Mở khóa QR'}
                              </button>
                              <label class="reuse-check">
                                <input type="checkbox" data-quick-reuse="${escapeHtml(a.id)}" ${a.allowPhotoReuse !== false ? 'checked' : ''} />
                                <span>Cho dùng lại ảnh</span>
                              </label>`
                      }
                    </div>
                  </div>
                  ${
                    !isSolo && a.shareMode === 'selected'
                      ? linkedInScope.length
                        ? `<div class="perm-people">
                            <span>Được phép xem (đã kết nối ngăn ${escapeHtml(catName)}):</span>
                            ${linkedInScope
                              .map(
                                (o) => `<label class="person-check">
                                  <input type="checkbox" data-quick-allow="${escapeHtml(a.id)}" value="${escapeHtml(o.id)}" ${allowed.includes(o.id) ? 'checked' : ''} />
                                  <span>${escapeHtml(o.name)} (${escapeHtml(o.code)})</span>
                                </label>`,
                              )
                              .join('')}
                          </div>`
                        : `<div class="perm-people">
                            <span>Chưa có ai kết nối với ${escapeHtml(active.name)} trong ngăn ${escapeHtml(catName)}. Hãy mời ở tab Kết nối bạn bè.</span>
                          </div>`
                      : ''
                  }
                </div>`
              })
              .join('')}
          </div>`
        : `<p class="copy">${escapeHtml(active.name)} chưa đăng câu chuyện nào. <a href="#post" class="action">Đăng kỷ niệm đầu tiên ${jump}</a></p>`
    }
  </div>`

  const sharedPanel = `<div class="circle-section" id="shared-visibility">
    <div class="circle-section-head">
      <h2>Bài được chia sẻ với ${escapeHtml(active.name)}</h2>
      <span class="folio">Chủ động ẩn/hiện trên trang của bạn</span>
    </div>
    ${
      sharedToMe.length
        ? `<div class="circle-rows">
            ${sharedToMe
              .map((a) => {
                const isHidden = MemoryStore.isAlbumHiddenForMember(a.id, active.id, st.hiddenMap)
                return `<div class="circle-row${isHidden ? ' is-muted' : ''}">
                  <a href="#case/${escapeHtml(a.id)}" class="perm-title">
                    <img src="${escapeHtml(sanitizeUrl(a.cover))}" alt="" />
                    <div>
                      <strong>${escapeHtml(a.title)}</strong>
                      <span class="circle-sub">Ngăn ${escapeHtml(getScopeLabel(a.category))} · Từ ${escapeHtml(getMemberDisplay(a.ownerId))} · ${isHidden ? 'Đang ẩn trên trang bạn' : 'Đang hiện trên trang bạn'}</span>
                    </div>
                  </a>
                  <div class="circle-row-btns">
                    ${
                      st.sampleMode
                        ? '<span class="scope-lock-tag">Chia sẻ mẫu</span>'
                        : `<button type="button" class="${isHidden ? 'action-solid' : 'action-outline'}" data-toggle-hide="${escapeHtml(a.id)}" data-hide-next="${isHidden ? 'show' : 'hide'}">
                            ${isHidden ? 'Hiện lại trên trang' : 'Ẩn khỏi trang tôi'}
                          </button>`
                    }
                  </div>
                </div>`
              })
              .join('')}
          </div>`
        : `<p class="copy">Hiện chưa có câu chuyện nào được chia sẻ cho ${escapeHtml(active.name)}. Hãy kiểm tra lại kết nối ở tab <strong>Kết nối bạn bè</strong>.</p>`
    }
  </div>`

  return `<section class="circle-page">
    <div class="circle-head">
      <h1>${lettering('Liên kết')}</h1>
      <p class="copy">Kết nối bạn bè và người thương độc lập theo từng ngăn. Ngăn <strong>Bản thân</strong> luôn giữ kín tuyệt đối cho riêng mình bạn.</p>
    </div>

    <div class="circle-main-tabs" role="tablist" aria-label="Quản lý liên kết và chia sẻ">
      <button type="button" role="tab" class="circle-main-tab" data-circle-tab="friends" aria-selected="${activeTab === 'friends'}">
        Kết nối bạn bè${pendingIncoming.length ? ` (${pendingIncoming.length} lời mời)` : ''}
      </button>
      <button type="button" role="tab" class="circle-main-tab" data-circle-tab="mine" aria-selected="${activeTab === 'mine'}">
        Quyền bài viết của tôi (${myAlbums.length})
      </button>
      <button type="button" role="tab" class="circle-main-tab" data-circle-tab="shared" aria-selected="${activeTab === 'shared'}">
        Bài được chia sẻ (${sharedToMe.length})
      </button>
    </div>

    <div class="circle-tab-panel" role="tabpanel">
      ${activeTab === 'mine' ? minePanel : activeTab === 'shared' ? sharedPanel : friendsPanel}
    </div>
  </section><footer><a href="#work">${grid} Về trang chủ ${escapeHtml(active.name)}</a><a href="#about">Câu chuyện chung ${jump}</a></footer>`
}


  return {
    getMemberById,
    getMemberDisplay,
    getScopeMembersLinked,
    getScopeLabel,
    renderTopMenuDrawerContent,
    renderCirclePage,
  }
}
