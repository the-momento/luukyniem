// ES Module feature: spreads (trang chủ tạp chí, bộ sưu tập, chi tiết album, giới thiệu, lưu bút).
import { escapeHtml, sanitizeUrl } from '../../core/dom.js'
import {
  getAlbumExcerpt,
  getAlbumMediaCounts,
  getAlbumVisualCover,
  getMediaPosterSrc,
  inferMediaType,
  isVideoLikeType,
} from '../../core/media.js'

export function init(context) {
  const get = (name) => context.getFeature(name) || {}
  const storage = context.storage
  const MemoryStore = storage
  const lettering = (t) => context.callFeature('letters', 'lettering', (x) => escapeHtml(x), t)
  const albumStoryBody = (p, isOwner) => context.callFeature('editorial', 'albumStoryBody', '', p, isOwner, {
    getMemberDisplay: (id) => env().getMemberDisplay(id),
    shareModes: get('projects').SHARE_MODES || {},
    categoryMap: get('projects').CATEGORY_MAP || {},
  })
  const interview = () => context.callFeature('editorial', 'interview', '')
  const sunday = (opts = {}) => context.callFeature('editorial', 'sunday', '', {
    images: get('projects').IMAGES || {},
    photo,
    jump,
    items: opts.items || null,
    sampleMode: opts.sampleMode !== false,
  })
  const env = () => context.getService('appState') || {
    get projects() { return [] },
    get guestbookNotes() { return [] },
    get sampleMode() { return false },
    get hasUserAlbums() { return false },
    get isLoggedIn() { return false },
    get activeMemberId() { return 'member-a' },
    get hiddenMap() { return {} },
    get homeFilter() { return 'all' },
    get featuredAlbumByCategory() { return {} },
    get showHiddenPanel() { return false },
    getActiveSortOrder: () => 'newest',
    getMemberById: () => ({ id: 'member-a', code: 'A', name: 'An', role: 'Chủ trang' }),
    getMemberDisplay: () => 'An (A)',
    getAccessibleAlbums: () => [],
    num: (n) => String(n).padStart(2, '0'),
    arr: '',
    grid: '',
    footer: '',
  }
  const CATEGORY_MAP = new Proxy({}, { get: (_, k) => (get('projects').CATEGORY_MAP || {})[k] })
  const IMAGES = new Proxy({}, { get: (_, k) => (get('projects').IMAGES || {})[k] })
  const quickCards = new Proxy([], { get: (_, k) => { const arr = get('projects').quickCards || []; const v = arr[k]; return typeof v === 'function' ? v.bind(arr) : v } })
  const getMemberById = (id) => env().getMemberById(id)
  const getMemberDisplay = (id) => env().getMemberDisplay(id)
  const getAccessibleAlbums = () => env().getAccessibleAlbums()
  const getActiveSortOrder = () => env().getActiveSortOrder()
  const num = (n) => env().num(n)
  const arr = '<svg class="arr" viewBox="0 0 42 27" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M0 13.5H39M26 1l13 12.5L26 26"/></svg>'
  const grid = '<svg width="17" height="17" viewBox="0 0 17 17" fill="currentColor" aria-hidden="true"><path d="M0 0h7v7H0zM10 0h7v7h-7zM0 10h7v7H0zM10 10h7v7h-7z"/></svg>'
  const footer = '<footer><a href="#work">Về trang chủ</a><a href="#post">+ Tạo mới <span class="up"></span></a></footer>'

  // Live getters mapped to appState service
  const stateProxy = {
    get projects() { return env().projects },
    get guestbookNotes() { return env().guestbookNotes || [] },
    get sampleMode() { return Boolean(env().sampleMode) },
    get hasUserAlbums() { return Boolean(env().hasUserAlbums) },
    get isLoggedIn() { return Boolean(env().isLoggedIn) },
    get activeMemberId() { return env().activeMemberId },
    get hiddenMap() { return env().hiddenMap },
    get homeFilter() { return env().homeFilter },
    get featuredAlbumByCategory() { return env().featuredAlbumByCategory || {} },
    get showHiddenPanel() { return env().showHiddenPanel },
  }

  function isAlbumPinned(p) {
    if (!p?.id || !p?.category) return false
    const map = stateProxy.featuredAlbumByCategory
    return Boolean(map && typeof map === 'object' && map[p.category] === p.id)
  }

  function pickSnapshotAlbum(list, filter = 'all') {
    const map = stateProxy.featuredAlbumByCategory || {}
    const hasVisual = (p) => Boolean(getAlbumVisualCover(p))
    if (['solo', 'couple', 'family', 'friends', 'pets'].includes(filter)) {
      const pinnedId = map[filter]
      const pinned = pinnedId ? list.find((p) => p?.id === pinnedId && hasVisual(p)) : null
      if (pinned) return pinned
      return (
        list.find((p) => p?.category === filter && hasVisual(p)) ||
        list.find((p) => hasVisual(p)) ||
        list.find((p) => p?.category === filter) ||
        list[0] ||
        null
      )
    }
    const pinnedIds = Object.values(map).filter(Boolean)
    for (const id of pinnedIds) {
      const matched = list.find((p) => p?.id === id && hasVisual(p))
      if (matched) return matched
    }
    return list.find((p) => hasVisual(p)) || list[0] || null
  }

  function buildStoryAlbums(list = []) {
    const unique = []
    const seen = new Set()
    for (const item of list) {
      if (!item?.id || seen.has(item.id)) continue
      seen.add(item.id)
      unique.push(item)
    }
    if (!unique.length) return []
    const now = new Date()
    const curYear = now.getFullYear()
    const curMonth = now.getMonth() + 1
    const parseMeta = (p) => {
      const raw = String(p.date || '').trim()
      const m = /^(\d{4})-(\d{2})/.exec(raw)
      if (m) {
        return { year: Number(m[1]), month: Number(m[2]), stamp: raw }
      }
      return { year: Number(p.year) || curYear, month: 0, stamp: String(p.year || '') }
    }
    const throwbacks = []
    const recent = []
    for (const p of unique) {
      const info = parseMeta(p)
      const isThrowback = info.month === curMonth && info.year < curYear
      if (isThrowback) throwbacks.push({ album: p, isThrowback: true, stamp: info.stamp })
      else recent.push({ album: p, isThrowback: false, stamp: info.stamp })
    }
    throwbacks.sort((a, b) => b.stamp.localeCompare(a.stamp))
    recent.sort((a, b) => b.stamp.localeCompare(a.stamp))
    return [...throwbacks, ...recent].slice(0, 6)
  }
// Page spreads for the Vietnamese memory book preserving the editorial portfolio layout.
const markSvg = (fill) =>
  'data:image/svg+xml,' +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <defs>
      <mask id="m-cut">
        <rect x="0" y="0" width="100" height="100" fill="white"/>
        <g transform="rotate(-38 50 50) translate(11 0)">
          <path d="M36.5 26 Q19 50 36.5 74 Q24 50 36.5 26 Z" fill="black"/>
        </g>
      </mask>
    </defs>
    <g mask="url(#m-cut)">
      <g transform="rotate(-38 50 50) translate(11 0)">
        <path d="M 62 15.4 A 36 36 0 1 0 62 84.6 A 36 36 0 0 1 62 15.4 Z" fill="${fill}" stroke="${fill}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>
      </g>
    </g></svg>`)

const smile = `<img class="flower" src="${markSvg('#ffffff', '#11110f')}" alt="">`
const jump = '<span class="up"></span>'
const aboutLink = '<a href="#about" class="action">Đọc câu chuyện ' + jump + '</a>'

function stampSvgData(index) {
  const configs = [
    {
      bg: '#ffd2e2',
      ink: '#7d112a',
      label: 'ĐÀ LẠT',
      art: '<path d="M20 74 L44 38 L62 62 L76 46 L94 74 Z" fill="#7d112a"/><circle cx="72" cy="28" r="9" fill="#ff5b36"/>',
    },
    {
      bg: '#ffda36',
      ink: '#14110f',
      label: 'HOA ĐÀO',
      art: '<g transform="translate(56 50)" fill="#e11d48"><circle cy="-14" r="9"/><circle cx="13" cy="-4" r="9"/><circle cx="8" cy="11" r="9"/><circle cx="-8" cy="11" r="9"/><circle cx="-13" cy="-4" r="9"/></g><circle cx="56" cy="50" r="6" fill="#fff2a9"/>',
    },
    {
      bg: '#1039a5',
      ink: '#e6ff7a',
      label: 'BIỂN XANH',
      art: '<circle cx="56" cy="36" r="14" fill="#ffda36"/><path d="M16 64 Q36 52 56 64 T96 64 V80 H16 Z" fill="#e6ff7a"/>',
    },
    {
      bg: '#114b3c',
      ink: '#fff0a3',
      label: 'CƠM NHÀ',
      art: '<path d="M28 52 H84 Q80 78 56 78 Q32 78 28 52 Z" fill="#fff0a3"/><path d="M44 42 Q40 32 46 24 M56 42 Q52 32 58 24 M68 42 Q64 32 70 24" stroke="#fff0a3" stroke-width="4" fill="none" stroke-linecap="round"/>',
    },
  ]
  const c = configs[index % configs.length]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 124">
    <rect x="2" y="2" width="108" height="120" rx="2" fill="#fffdf4" stroke="${c.ink}" stroke-width="2" stroke-dasharray="6 4"/>
    <rect x="10" y="10" width="92" height="104" fill="${c.bg}"/>
    ${c.art}
    <text x="56" y="104" font-family="Anton, Impact, sans-serif" font-size="14" fill="${c.ink}" text-anchor="middle">${c.label}</text>
  </svg>`
  return 'data:image/svg+xml,' + encodeURIComponent(svg)
}

const stamps = [
  [0, 'Tem Đà Lạt'],
  [1, 'Tem Hoa Đào'],
  [2, 'Tem Biển Xanh'],
  [3, 'Tem Cơm Nhà'],
]

const img = (src, alt, top = false) =>
  `<img src="${escapeHtml(sanitizeUrl(src))}" alt="${escapeHtml(alt)}" ${top ? 'fetchpriority="high"' : 'loading="lazy"'}>`

const invitation = (bio = false) => `<section class="invite">
  <div class="edge"><span>Có một kỷ niệm mới muốn cất giữ?</span><span>Riêng tư · Liên kết · Dùng chung</span></div>
  <a class="hello" href="#post" aria-label="Mở trang tạo kỷ niệm mới">${bio ? '+ Tạo mới' : lettering('Tạo mới ngay!')}</a>
  <div class="edge">
    <a class="action" href="#post">+ Tạo mới ${jump}</a>
    <button type="button" data-top>Về đầu trang ↑</button>
  </div>
</section>`

function filterAlbumsList(list, filter) {
  if (filter === 'mine') return list.filter((p) => p.ownerId === stateProxy.activeMemberId)
  if (filter === 'shared') return list.filter((p) => p.ownerId !== stateProxy.activeMemberId)
  if (['solo', 'couple', 'family', 'friends', 'pets'].includes(filter)) {
    return list.filter((p) => p.category === filter)
  }
  return list
}

function renderHiddenDrawer() {
  if (!stateProxy.showHiddenPanel) return ''
  const active = getMemberById(stateProxy.activeMemberId)
  const hiddenList = getAccessibleAlbums().filter((a) =>
    MemoryStore.isAlbumHiddenForMember(a.id, active.id, stateProxy.hiddenMap),
  )
  if (!hiddenList.length) return ''
  return `<div class="hidden-drawer">
    <div class="hidden-drawer-head">
      <strong>Đang ẩn trên trang của ${escapeHtml(active.name)} (${hiddenList.length})</strong>
      <button type="button" data-toggle-hidden-panel>Đóng ×</button>
    </div>
    <div class="hidden-drawer-list">
      ${hiddenList
        .map(
          (a) => `<div class="hidden-drawer-item">
            <span>${escapeHtml(a.title)} (${escapeHtml(getMemberDisplay(a.ownerId))})</span>
            <button type="button" data-toggle-hide="${escapeHtml(a.id)}" data-hide-next="show">Hiện lại</button>
          </div>`,
        )
        .join('')}
    </div>
  </div>`
}

function formatCardDateTime(p) {
  if (!p) return ''
  const rawDate = String(p.date || '').trim()
  const baseDate = rawDate
    ? MemoryStore.formatVietnameseDate(rawDate)
    : p.year
      ? String(p.year)
      : ''
  let timePart = ''
  if (rawDate.includes('T')) {
    const dt = new Date(rawDate)
    if (!Number.isNaN(dt.getTime())) {
      timePart = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
    }
  } else if (p.time && typeof p.time === 'string') {
    timePart = p.time.trim()
  }
  return timePart ? `${baseDate} · ${timePart}` : baseDate
}

function getAlbumSlides(p) {
  const slides = []
  const seen = new Set()
  const pushSlide = (item, fallbackAlt, fallbackCap) => {
    if (!item || typeof item !== 'object') return
    const type = inferMediaType(item)
    const cleanSrc = String(item.src || item.previewSrc || item.media?.url || '').trim()
    const poster = getMediaPosterSrc(item)
    const dedupeKey = `${type}:${cleanSrc || poster}`
    if ((!cleanSrc && !poster) || seen.has(dedupeKey)) return
    seen.add(dedupeKey)
    slides.push({
      type,
      src: cleanSrc,
      poster,
      alt: item.alt || fallbackAlt || p.alt || p.title || '',
      caption: item.caption || fallbackCap || '',
    })
  }
  if (Array.isArray(p.gallery) && p.gallery.length) {
    for (const g of p.gallery) pushSlide(g)
  }
  if (!slides.length && p.cover) {
    pushSlide({ type: 'image', src: p.cover, alt: p.alt || p.title, caption: '' })
  }
  return slides
}

function formatUnlockSchedule(album) {
  const raw = album?.unlockAt || album?.audioMedia?.unlockAt || ''
  const ms = raw ? Date.parse(String(raw).trim()) : NaN
  if (!Number.isFinite(ms) || ms <= Date.now()) return ''
  const d = new Date(ms)
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function renderPrintsGrid(filter = 'all') {
  const visible = stateProxy.projects
  const list = filterAlbumsList(visible, filter)
  if (!list.length) {
    return `<div class="empty-filter">
      <p>Chưa có câu chuyện nào hiển thị trong mục này.</p>
      <a href="#post" class="action-btn">+ Tạo mới</a>
    </div>`
  }
  return list
    .map((p, i) => {
      const isMine = p.ownerId === stateProxy.activeMemberId
      const isSolo = p.category === 'solo'
      const catText = p.categoryLabel || CATEGORY_MAP[p.category]
      const dateTimeText = formatCardDateTime(p)
      const slides = getAlbumSlides(p)
      const multi = slides.length > 1
      const ownerTag = isMine
        ? `Của ${getMemberDisplay(p.ownerId)}`
        : `${catText} · từ ${getMemberDisplay(p.ownerId)}`
      const privacyNote = isMine
        ? isSolo
          ? ' · Chỉ mình bạn'
          : ` · ${p.shareMode === 'private' ? 'Riêng tư' : p.shareMode === 'selected' ? `Chọn người (${catText})` : `Liên kết ${catText}`}`
        : ''
      const caseHref = `#case/${escapeHtml(p.id)}`
      const isTextOnly = !slides.length
      const slidesHtml = isTextOnly
        ? (() => {
            const excerpt = getAlbumExcerpt(p, 150)
            const pvFont = ['editorial', 'modern', 'hand'].includes(p.fontStyle) ? p.fontStyle : 'editorial'
            const pvSize = ['sm', 'md', 'lg'].includes(p.textSize) ? p.textSize : 'md'
            return `<a href="${caseHref}" class="print-slide print-text-cover" data-font-style="${pvFont}" data-text-size="${pvSize}" style="--card-surface: ${escapeHtml(p.surface || '#1f1c18')}; --card-color: ${escapeHtml(p.color || '#fffdf4')}" aria-label="${escapeHtml(p.title)} — Thư tay">
              <span class="print-text-kicker">Thư tay · ${escapeHtml(catText)}</span>
              <strong class="print-text-headline">${escapeHtml(p.title)}</strong>
              ${excerpt ? `<p class="print-text-excerpt">${escapeHtml(excerpt)}</p>` : ''}
            </a>`
          })()
        : slides
            .map((s, si) => {
              const isVid = isVideoLikeType(s.type)
              const visualSrc = isVid ? s.poster : s.src
              if (isVid && !visualSrc) {
                return `<a href="${caseHref}" class="print-slide print-video-slate" draggable="false" aria-label="${escapeHtml(p.title)} — Video ${si + 1}/${slides.length}">
                  <span class="print-play-orb" aria-hidden="true">▶</span>
                  <span class="print-video-kind">${s.type === 'embed' ? 'YouTube' : 'Video'}</span>
                </a>`
              }
              return `<a href="${caseHref}" class="print-slide" draggable="false" aria-label="${escapeHtml(p.title)} — ${isVid ? 'Video' : 'Ảnh'} ${si + 1}/${slides.length}">
                <img src="${escapeHtml(sanitizeUrl(visualSrc))}" alt="${escapeHtml(s.alt)}" loading="${i < 2 && si === 0 ? 'eager' : 'lazy'}" draggable="false">
                ${isVid ? `<span class="print-video-badge" aria-hidden="true">▶ ${s.type === 'embed' ? 'YouTube' : 'Video'}</span>` : ''}
              </a>`
            })
            .join('')
      const dotsHtml = multi
        ? `<div class="print-dots" data-print-dots aria-hidden="true">${slides
            .map((_, di) => `<span class="${di === 0 ? 'is-active' : ''}"></span>`)
            .join('')}</div>`
        : ''
      const controlsHtml = multi
        ? `<span class="print-count" data-print-count aria-live="polite">1 / ${slides.length}</span>
          <button type="button" class="print-nav print-nav-prev" data-print-step="-1" aria-label="Xem mục trước của ${escapeHtml(p.title)}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
          <button type="button" class="print-nav print-nav-next" data-print-step="1" aria-label="Xem mục tiếp theo của ${escapeHtml(p.title)}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
          ${dotsHtml}`
        : ''

      return `<div data-enter class="print${isTextOnly ? ' is-text-only' : ''}">
        <div class="print-media${multi ? ' is-multi' : ''}${isTextOnly ? ' is-text-cover' : ''}" data-print-carousel data-total="${Math.max(1, slides.length)}">
          <div class="print-track" data-print-track role="region" aria-label="Lướt xem nội dung ${escapeHtml(p.title)}">${slidesHtml}</div>
          <span class="print-index" aria-label="Mục số ${i + 1}">${num(i + 1)}</span>
          ${controlsHtml}
        </div>
        <a href="${caseHref}" class="print-caption">
          <div class="print-title-row">
            <span class="print-title">${escapeHtml(p.title)}</span>
            ${jump}
          </div>
          <div class="print-meta-row">
            <span class="print-cat">${escapeHtml(catText)}</span>
            <span class="print-date">${escapeHtml(dateTimeText)}</span>
            ${
              (() => {
                const unlockText = formatUnlockSchedule(p)
                return unlockText ? `<span class="print-unlock-note">· Mở niêm phong: ${escapeHtml(unlockText)}</span>` : ''
              })()
            }
          </div>
        </a>
        <div class="print-owner-bar">
          <span>${escapeHtml(ownerTag)}${escapeHtml(privacyNote)}</span>
          <span class="print-owner-actions">
            ${
              isMine && !stateProxy.sampleMode && !env().guestView
                ? (() => {
                    const pinned = isAlbumPinned(p)
                    return `<button type="button" class="print-pin-btn${pinned ? ' is-pinned' : ''}" data-pin-featured="${escapeHtml(p.id)}" data-pin-cat="${escapeHtml(p.category)}" aria-pressed="${pinned}"><span>${pinned ? 'Đang ghim' : 'Ghim bìa'}</span></button>`
                  })()
                : ''
            }
            ${
              !isMine
                ? `<button type="button" class="print-hide-btn" data-toggle-hide="${escapeHtml(p.id)}" data-hide-next="hide">Ẩn khỏi trang tôi</button>`
                : isSolo
                  ? `<span class="print-lock-note">Riêng tư cố định</span>`
                  : `<a href="#edit/${escapeHtml(p.id)}" class="print-edit-link">Quyền chia sẻ</a>`
            }
          </span>
        </div>
      </div>`
    })
    .join('')
}

function homeSpreads() {
  const activeFilter = stateProxy.homeFilter || 'all'
  const active = getMemberById(stateProxy.activeMemberId)
  const mineCount = stateProxy.projects.filter((p) => p.ownerId === active.id).length
  const sharedCount = stateProxy.projects.filter((p) => p.ownerId !== active.id).length

  const folderCards = (() => {
    if (stateProxy.sampleMode) return quickCards
    const out = []
    for (const album of stateProxy.projects) {
      const cover = getAlbumVisualCover(album)
      if (!cover) continue
      const label = String(album?.title || '').trim() || 'Kỷ niệm'
      out.push([cover, label, String(album?.alt || '').trim() || label])
    }
    return out
  })()

  const folderSection = folderCards.length
    ? `<section class="folder spread">
    <div class="stack">
      ${folderCards.map(([src, label, alt], i) => `<button type="button" aria-label="Xem tấm ảnh tiếp theo" data-turn data-card-title="${escapeHtml(label)}" ${i ? 'inert' : ''} style="--card:${i};z-index:${folderCards.length - i}"${i > 3 ? ' data-stack-hidden="1"' : ''}>${img(src, alt)}</button>`).join('')}
    </div>
    <div>
      <span>Lấy từ cuộn phim điện thoại</span>
      <h2 class="big">Khoảnh khắc nhỏ</h2>
      <p class="copy">Những tấm ảnh chụp vội nhưng luôn khiến lòng mình ấm lại mỗi khi tình cờ lướt qua. Chạm vào để lật từng tấm nhé.</p>
      <div class="flip">
        <button type="button" data-turn aria-label="Xem ảnh tiếp theo" ${folderCards.length <= 1 ? 'disabled' : ''}>${arr}</button>
        <span role="status">01 / ${escapeHtml(folderCards[0][1])}</span>
      </div>
    </div>
  </section>`
    : ''

  const snapAlbum = pickSnapshotAlbum(stateProxy.projects, activeFilter)
  const snapHref = snapAlbum?.id ? `#case/${escapeHtml(snapAlbum.id)}` : '#post'
  const snapAria = snapAlbum?.title
    ? `Mở album ${snapAlbum.title}`
    : 'Tạo kỷ niệm mới'
  const snapCover = snapAlbum ? getAlbumVisualCover(snapAlbum) : ''
  const snapSrc = stateProxy.sampleMode ? snapCover || IMAGES.p4 : snapCover || IMAGES.p4
  const snapAlt = stateProxy.sampleMode
    ? snapAlbum?.alt || snapAlbum?.title || 'Đôi bạn cầm ván lướt sóng sải bước trên bãi cát vàng dưới ánh hoàng hôn.'
    : snapAlbum?.title || 'Khoảnh khắc kỷ niệm của bạn.'
  const storyItems = buildStoryAlbums(stateProxy.projects)
  const storiesStripHtml = storyItems.length
    ? `<div class="stories-strip" role="region" aria-label="Hồi ức nổi bật">
        ${storyItems
          .map(({ album, isThrowback }) => {
            const label = String(album.title || 'Kỷ niệm').trim()
            const visualCover = getAlbumVisualCover(album)
            const counts = getAlbumMediaCounts(album)
            const mediaInner = visualCover
              ? `<img src="${escapeHtml(sanitizeUrl(visualCover))}" alt="" loading="lazy" decoding="async" />`
              : `<span class="story-card-text-cover" style="--card-surface: ${escapeHtml(album.surface || '#1f1c18')}; --card-color: ${escapeHtml(album.color || '#fffdf4')}">
                  <span class="story-card-text-kicker">${counts.isTextOnly ? 'Thư tay' : 'Video'}</span>
                </span>`
            return `<button type="button" class="story-card" data-open-tiktok-album="${escapeHtml(album.id)}" aria-label="Xem vuốt hồi ức ${escapeHtml(label)}">
              <span class="story-card-media">
                ${mediaInner}
                <span class="story-card-scrim" aria-hidden="true"></span>
                ${isThrowback ? '<span class="story-card-kicker">Năm trước</span>' : counts.hasVideo ? '<span class="story-card-play" aria-hidden="true">▶</span>' : ''}
                <span class="story-card-title">${escapeHtml(label)}</span>
              </span>
            </button>`
          })
          .join('')}
      </div>`
    : ''

  return `<section class="start spread">
    <div data-enter>
      <span>Đang xem trang của ${escapeHtml(active.name)} (${escapeHtml(active.code)})</span>
      <h2 class="big">Lưu lại kỷ niệm riêng và kết nối đúng ngăn với đúng người.</h2>
      <p class="copy">Mỗi ngăn hoạt động độc lập: <strong>Bản thân</strong> luôn chỉ mình bạn thấy. Liên kết ở <strong>Cặp đôi</strong> chỉ chia sẻ bài Cặp đôi; <strong>Gia đình</strong> và <strong>Bạn thân</strong> tách biệt hoàn toàn cho tới khi bạn chủ động liên kết riêng.</p>
      <div class="start-actions">
        <button type="button" class="action-solid hero-primary-cta" data-open-tiktok-feed>Xem vuốt</button>
        <a href="#post" class="action">+ Tạo mới ${jump}</a>
      </div>
    </div>
    <a href="${snapHref}" class="snapshot" data-hero-snapshot aria-label="${escapeHtml(snapAria)}">
      ${img(snapSrc, snapAlt)}
      ${smile}
    </a>
  </section>
  <section class="shelf spread" id="collection">
    <h2 class="wide" data-enter>${lettering('Bộ sưu tập')}</h2>
    ${storiesStripHtml}
    <div class="shelf-bar">
      <div class="filter-tabs" role="group" aria-label="Lọc album theo chủ đề hoặc nguồn">
        <button type="button" data-filter="all" aria-pressed="${activeFilter === 'all'}">Tất cả (${stateProxy.projects.length})</button>
        <button type="button" data-filter="mine" aria-pressed="${activeFilter === 'mine'}">Của ${escapeHtml(active.code)} (${mineCount})</button>
        <button type="button" data-filter="shared" aria-pressed="${activeFilter === 'shared'}">Chia sẻ (${sharedCount})</button>
        <button type="button" data-filter="solo" aria-pressed="${activeFilter === 'solo'}">Bản thân</button>
        <button type="button" data-filter="couple" aria-pressed="${activeFilter === 'couple'}">Cặp đôi</button>
        <button type="button" data-filter="family" aria-pressed="${activeFilter === 'family'}">Gia đình</button>
        <button type="button" data-filter="friends" aria-pressed="${activeFilter === 'friends'}">Bạn bè</button>
        <button type="button" data-filter="pets" aria-pressed="${activeFilter === 'pets'}">Thú cưng</button>
      </div>
      <div class="shelf-actions">
        <select class="sort-select" data-sort-order aria-label="Sắp xếp theo thời gian">
          <option value="newest" ${getActiveSortOrder() === 'newest' ? 'selected' : ''}>Mới → Cũ</option>
          <option value="oldest" ${getActiveSortOrder() === 'oldest' ? 'selected' : ''}>Cũ → Mới</option>
        </select>
        <div class="view-mode-switch" role="group" aria-label="Chế độ xem bộ sưu tập">
          <button type="button" class="view-mode-btn is-active" data-set-view-mode="classic" aria-pressed="true">Tạp chí</button>
          <button type="button" class="view-mode-btn" data-open-tiktok-feed aria-pressed="false">Xem vuốt</button>
        </div>
      </div>
    </div>
    ${renderHiddenDrawer()}
    <div class="prints" data-prints>${renderPrintsGrid(activeFilter)}</div>
  </section>
  ${folderSection}${invitation()}`
}

function photo(src, alt, caption, cls = '', top = false) {
  return `<figure class="${cls}" ${top ? '' : 'data-enter'}>
    <button type="button" class="zoom" aria-label="Phóng to ảnh, ${escapeHtml(caption)}" data-photo-name="${escapeHtml(caption)}">
      ${img(src, alt, top)}<span aria-hidden="true">+</span>
    </button>
    <figcaption>${escapeHtml(caption)}</figcaption>
  </figure>`
}

function study(p) {
  const isGuestView = Boolean(env().guestView)
  const isOwner = !isGuestView && p.ownerId === stateProxy.activeMemberId
  const isSolo = p.category === 'solo'
  const isPaid = p.isPaid === true
  const billingOn = context.getFeature('legal')?.isBillingEnabled?.() === true
  const isUnlocked = isPaid || !billingOn
  const catText = p.categoryLabel || CATEGORY_MAP[p.category]
  const isHidden = !isGuestView && MemoryStore.isAlbumHiddenForMember(p.id, stateProxy.activeMemberId, stateProxy.hiddenMap)
  const navPool = isGuestView ? [p] : stateProxy.projects.length ? stateProxy.projects : [p]
  const curIdx = navPool.findIndex((item) => item.id === p.id)
  const next = navPool[(curIdx + 1) % navPool.length]
  const ownerLabel = isGuestView
    ? `Trang kỷ niệm công khai · Ngăn ${catText}`
    : isOwner
      ? `Chủ sở hữu: ${getMemberDisplay(p.ownerId)} (Bạn)`
      : `Ngăn ${catText} · từ ${getMemberDisplay(p.ownerId)}`
  const shareLabel = isGuestView
    ? 'Chỉ xem'
    : isSolo
      ? 'Chỉ mình bạn'
      : p.shareMode === 'private'
        ? 'Đang riêng tư'
        : p.shareMode === 'selected'
          ? `Chọn người (${catText})`
          : `Chia sẻ ngăn ${catText}`

  const shareStatusMeta = isSolo
    ? { label: 'Chỉ mình bạn', cls: 'is-solo' }
    : !isUnlocked
      ? { label: 'Dùng thử', cls: 'is-trial' }
      : p.shareMode === 'private'
        ? { label: 'Đang riêng tư', cls: 'is-private' }
        : { label: 'Đang mở QR công khai', cls: 'is-public' }
  const shareBadgeHtml = `<span class="case-share-badge ${shareStatusMeta.cls}">${escapeHtml(shareStatusMeta.label)}</span>`

  const studyTextSize = ['sm', 'md', 'lg'].includes(p.textSize) ? p.textSize : 'md'
  const studyFontStyle = ['editorial', 'modern', 'hand'].includes(p.fontStyle) ? p.fontStyle : 'editorial'
  const studyOverlayRaw = Number(p.bgOverlay)
  const studyOverlay = Number.isFinite(studyOverlayRaw) ? Math.max(0, Math.min(85, Math.round(studyOverlayRaw))) : 48
  const studyBlurRaw = Number(p.bgBlur)
  const studyBlur = Number.isFinite(studyBlurRaw) ? Math.max(0, Math.min(16, Math.round(studyBlurRaw))) : 0

  return `<article class="study ${escapeHtml(p.id)}" data-text-size="${studyTextSize}" data-font-style="${studyFontStyle}" style="--album-bg-overlay:${(studyOverlay / 100).toFixed(2)};--album-bg-blur:${studyBlur}px">
    ${
      isOwner && !isGuestView && formatUnlockSchedule(p)
        ? `<div class="shared-notice">
            <span><strong>Đang hẹn giờ mở niêm phong:</strong> Người nhận link/QR sẽ thấy đồng hồ đếm ngược đến <strong>${escapeHtml(formatUnlockSchedule(p))}</strong>. Riêng bạn (chủ sở hữu) luôn xem và chỉnh sửa bình thường.</span>
          </div>`
        : ''
    }
    ${
      isGuestView
        ? p.__isGuestDraftPreview
          ? `<nav class="guest-draft-dock" aria-label="Điều khiển bản xem thử">
              <button type="button" class="guest-draft-dock-btn" data-exit-guest-preview>← Quay lại chỉnh sửa</button>
              <button type="button" class="guest-draft-dock-btn guest-draft-dock-primary" data-draft-save-qr>Lưu &amp; Lấy mã QR chia sẻ</button>
            </nav>`
          : p.__isOwnerPreview
            ? `<div class="guest-view-banner">
                <span><strong>Chế độ xem thử như khách:</strong> Đây là giao diện người nhận link hoặc quét mã QR nhìn thấy.</span>
                <button type="button" class="guest-exit-preview-btn" data-exit-guest-preview>← Thoát xem thử</button>
              </div>`
            : ''
        : `<div class="case-owner-strip">
            <span>${escapeHtml(ownerLabel)} · ${escapeHtml(shareLabel)}</span>
            <div class="case-meta-bar">
              ${
                isOwner && !stateProxy.sampleMode && !isGuestView
                  ? (() => {
                      const pinned = isAlbumPinned(p)
                      return `<button type="button" class="case-pin-btn${pinned ? ' is-pinned' : ''}" data-pin-featured="${escapeHtml(p.id)}" data-pin-cat="${escapeHtml(p.category)}" aria-pressed="${pinned}"><span>${pinned ? 'Đang ghim trang bìa' : 'Ghim lên trang bìa'}</span></button>`
                    })()
                  : ''
              }
              ${
                isOwner && !isSolo
                  ? `${shareBadgeHtml}
                     <button type="button" class="case-share-btn" data-open-share="${escapeHtml(p.id)}">
                       ${isUnlocked ? 'Chia sẻ &amp; mã QR' : 'Mở khóa chia sẻ QR'}
                     </button>`
                  : ''
              }
              ${
                isOwner
                  ? `<a href="#edit/${escapeHtml(p.id)}">${isSolo ? 'Sửa album' : 'Sửa &amp; chia sẻ'}</a>`
                  : `<button type="button" data-toggle-hide="${escapeHtml(p.id)}" data-hide-next="${isHidden ? 'show' : 'hide'}">
                       ${isHidden ? 'Hiện lại trên trang tôi' : 'Ẩn khỏi trang tôi'}
                     </button>`
              }
            </div>
          </div>`
    }
    ${
      isOwner && !isSolo && billingOn && !isPaid
        ? `<div class="case-pay-notice">
            <span><strong>Chế độ dùng thử:</strong> Bạn vẫn có thể chỉnh sửa và xem trước bình thường. Cần kích hoạt mở khóa để chia sẻ công khai bằng Link &amp; mã QR.</span>
            <button type="button" data-open-payment="${escapeHtml(p.id)}">Hướng dẫn thanh toán</button>
          </div>`
        : ''
    }
    ${
      !isGuestView && !isOwner
        ? `<div class="shared-notice">
            <span>Ngăn <strong>${escapeHtml(catText)}</strong> · chia sẻ bởi <strong>${escapeHtml(getMemberDisplay(p.ownerId))}</strong>. ${p.allowPhotoReuse !== false ? 'Chủ sở hữu cho phép dùng lại ảnh này trong album mới của bạn.' : 'Chỉ xem (chủ sở hữu tắt dùng lại ảnh).'}</span>
            ${isHidden ? '<span>(Hiện đang ẩn khỏi trang chủ của bạn)</span>' : ''}
          </div>`
        : isOwner && isSolo
          ? `<div class="shared-notice">
              <span>Đây là kỷ niệm thuộc ngăn <strong>Bản thân</strong> — luôn riêng tư, chỉ một mình bạn xem được.</span>
            </div>`
          : ''
    }
    <h1>${lettering(p.title)}</h1>
    ${(() => {
      const heroCover = getAlbumVisualCover(p)
      const mediaCounts = getAlbumMediaCounts(p)
      const metaLine = `${p.location || 'Việt Nam'} · ${MemoryStore.formatVietnameseDate(p.date || `${p.year}-01-01`)}`
      const chapterLabels = mediaCounts.isTextOnly
        ? ['Câu chuyện', 'Ghi chú']
        : isGuestView
          ? ['Câu chuyện', 'Ghi chú', 'Bộ sưu tập']
          : ['Câu chuyện', 'Ghi chú', 'Màu phim', 'Bộ sưu tập']
      const heroHtml = heroCover
        ? photo(heroCover, p.alt || p.title, metaLine, 'outcome', true)
        : `<div class="letter-hero" data-enter>
            <span class="letter-hero-kicker">${mediaCounts.isTextOnly ? 'Thư tay · Nhật ký' : 'Video kỷ niệm'}</span>
            <p class="letter-hero-meta">${escapeHtml(metaLine)}</p>
          </div>`
      return `${heroHtml}
      <div class="chapters" aria-label="Di chuyển nhanh trong album">
        ${chapterLabels.map((n, i) => `<button type="button" data-chapter="${i}">${n}</button>`).join('')}
        <div class="view-mode-switch is-inline" role="group" aria-label="Chuyển chế độ xem album">
          <button type="button" class="view-mode-btn is-active" data-set-view-mode="classic" aria-pressed="true">Tạp chí</button>
          <button type="button" class="view-mode-btn" data-open-tiktok-album="${escapeHtml(p.id)}" aria-pressed="false">Xem vuốt</button>
        </div>
        <button type="button" data-top aria-label="Về đầu trang">↑</button>
      </div>`
    })()}
    ${albumStoryBody(p, isOwner)}
    ${!isGuestView && next.id !== p.id ? `<a class="next" href="#case/${escapeHtml(next.id)}"><span>Kỷ niệm tiếp theo ${arr}</span>${lettering(next.title)}</a>` : ''}
    ${
      isOwner
        ? `<section class="case-danger-zone" aria-label="Thao tác chủ sở hữu album">
            <div class="case-owner-bottom-actions">
              ${shareBadgeHtml}
              <button type="button" class="case-share-bottom-btn" data-open-share="${escapeHtml(p.id)}">
                Chia sẻ &amp; mã QR
              </button>
              <button type="button" class="case-danger-trigger" data-ask-delete="${escapeHtml(p.id)}" aria-expanded="false" aria-controls="case-delete-confirm">Xóa album</button>
            </div>
            <div class="case-confirm-wrap" id="case-delete-confirm" data-delete-confirm data-open="false" aria-hidden="true" inert>
              <div class="case-confirm-inner">
                <div class="inline-confirm">
                  <span class="case-confirm-text">Xóa vĩnh viễn album “${escapeHtml(p.title)}”? Không thể hoàn tác nếu chưa sao lưu.</span>
                  <div class="inline-confirm-btns">
                    <button type="button" data-cancel-delete>Hủy</button>
                    <button type="button" class="danger-btn" data-confirm-delete="${escapeHtml(p.id)}">Xác nhận xóa</button>
                  </div>
                </div>
              </div>
            </div>
          </section>`
        : ''
    }
  </article>${
    isGuestView
      ? `<section class="guest-wish-card" aria-label="Gửi lời chúc tới người tạo">
          <div class="guest-wish-head">
            <h3>Gửi lời chúc cho ${escapeHtml(String(p.ownerDisplay || '').trim() || 'người gửi')}</h3>
            <p>Viết một dòng ngắn rồi sao chép để gửi qua tin nhắn, Zalo hoặc Messenger nhé.</p>
          </div>
          <div class="guest-wish-row">
            <input type="text" maxlength="240" data-guest-wish-input placeholder="Chúc hai bạn luôn hạnh phúc và có thêm thật nhiều chuyến đi đẹp…" aria-label="Lời chúc của bạn" />
            <button type="button" class="action-solid guest-wish-copy-btn" data-guest-wish-copy>Sao chép lời chúc</button>
          </div>
          <p class="guest-wish-status" role="status" data-guest-wish-status></p>
        </section>
        <footer class="guest-credit-line" aria-label="Thông tin trang kỷ niệm">
          <span>Trang kỷ niệm được gửi từ <strong>LuuKyNiem.com</strong></span>
          <span aria-hidden="true">·</span>
          <a href="./">Tạo trang của riêng bạn →</a>
        </footer>`
      : footer
  }`
}

const timeline = [
  [
    '2025',
    'Ngăn riêng tư Bản thân',
    'Minh Anh (MA) lưu giữ những thước phim cũ, máy ảnh bạc và góc hoài niệm riêng — các bài trong ngăn Bản thân luôn chỉ một mình chủ sở hữu nhìn thấy.',
    'hoai-niem',
  ],
  [
    '2025',
    'Góc ấm Gia đình',
    'Liên kết riêng với Mẹ & Gia đình (GĐ) trong ngăn Gia đình để gom trọn những bức ảnh tổ ấm, đôi bàn tay tần tảo và chú chó nhỏ trên triền núi.',
    'to-am',
  ],
  [
    '2026',
    'Mở rộng Cặp đôi & Bạn thân',
    'Hoàng Nam (HN) ở ngăn Cặp đôi và Hội bạn Đại học (ĐH) ở ngăn Bạn thân hoàn toàn tách biệt — mỗi chuyến đi, đêm nhạc hay hoàng hôn đều nằm đúng ngăn riêng.',
    'thanh-xuan',
    'hoang-hon',
    'dem-nhac',
  ],
]

const testimonials = [
  [
    '“Mỗi lần mở ngăn Gia đình lên là cả nhà lại rưng rưng nhìn lại tấm ảnh cha công kênh con và đôi tay ven biển, chẳng bị lẫn với album riêng khác.”',
    'Mẹ & Gia đình (GĐ) / Gia đình',
  ],
  [
    '“Thích nhất là ngăn Cặp đôi chỉ hai đứa thấy nhau — hoàng hôn biển, con ngõ đá và bờ vịnh đêm đều nằm gọn trong cuốn tạp chí chung.”',
    'Hoàng Nam (HN) / Người yêu',
  ],
  [
    '“Ngăn Bạn thân tách riêng hẳn, tụi mình tha hồ gom ảnh đêm nhạc, sticker lấp lánh và những chiều đeo tai nghe học bài cùng nhau.”',
    'Hội bạn Đại học (ĐH) / Bạn thân',
  ],
]

const cornerNotes = [
  [
    IMAGES.p10,
    'Thước phim 35mm',
    'Đôi tay nâng niu chiếc máy ảnh phim bạc cổ điển bọc bao da nâu.',
    'Chậm rãi hơn một nhịp trước khi bấm máy, mỗi khung hình phim cũ đều lưu giữ trọn vẹn nắng ấm và cảm xúc rất thật.',
  ],
  [
    IMAGES.p18,
    'Chiều bên vịnh',
    'Cặp đôi cười rạng rỡ trước bờ vịnh lúc thành phố lên đèn.',
    'Hoàng hôn nhuộm hồng đường chân trời, gió vịnh mát rượi và nụ cười rạng rỡ đủ làm nền cho một buổi tối khó quên.',
  ],
  [
    IMAGES.p16,
    'Góc gương tổ ấm',
    'Bóng người cầm máy ảnh phản chiếu qua gương vòm treo sao giấy thủ công.',
    'Niềm vui nhỏ bé từ những ngôi sao giấy tự gấp và ánh sáng dịu dàng phản chiếu trong góc phòng quen thuộc.',
  ],
]

function buildRealTimelineGroups(albums) {
  const byYear = new Map()
  for (const album of albums) {
    if (!album?.id) continue
    const y = String(album.year || (album.date ? String(album.date).slice(0, 4) : new Date().getFullYear()))
    if (!byYear.has(y)) byYear.set(y, [])
    byYear.get(y).push(album)
  }
  return [...byYear.entries()]
    .sort((a, b) => Number(b[0]) - Number(a[0]))
    .slice(0, 3)
    .map(([year, list]) => ({
      year,
      heading: `${list.length} album trong năm ${year}`,
      copy: list
        .slice(0, 2)
        .map((a) => a.title)
        .filter(Boolean)
        .join(' · '),
      albums: list.slice(0, 4),
    }))
}

function buildRealSundayItems(albums) {
  const out = []
  const seenSrc = new Set()
  for (const album of albums) {
    if (!album?.id) continue
    const candidates = []
    const visualCover = getAlbumVisualCover(album)
    if (visualCover) {
      candidates.push({
        src: visualCover,
        alt: album.alt || album.title || 'Ảnh kỷ niệm',
        title: album.title || 'Kỷ niệm',
        caption: album.date ? `${MemoryStore.formatVietnameseDate(album.date)} / ${album.title}` : album.title,
        story: album.lead || '',
        href: `#case/${album.id}`,
      })
    }
    if (Array.isArray(album.gallery)) {
      for (const ph of album.gallery) {
        if (!ph) continue
        const thumb = isVideoLikeType(inferMediaType(ph)) ? getMediaPosterSrc(ph) : ph.src
        if (!thumb) continue
        candidates.push({
          src: thumb,
          alt: ph.alt || ph.caption || album.title || 'Ảnh kỷ niệm',
          title: album.title || 'Kỷ niệm',
          caption: ph.caption || album.title,
          story: album.lead || '',
          href: `#case/${album.id}`,
        })
      }
    }
    for (const c of candidates) {
      if (seenSrc.has(c.src)) continue
      seenSrc.add(c.src)
      out.push(c)
      if (out.length >= 3) return out
      break
    }
  }
  return out
}

function about() {
  const isSample = stateProxy.sampleMode
  const realAlbums = isSample ? [] : stateProxy.projects.filter((p) => p && p.id)

  if (!isSample && (!stateProxy.isLoggedIn || realAlbums.length === 0)) {
    const ctaHtml = !stateProxy.isLoggedIn
      ? `<button type="button" class="empty-book-cta" data-open-auth="login">Đăng nhập / Tạo trang</button>`
      : `<a href="#post" class="empty-book-cta">+ Tạo kỷ niệm đầu tiên</a>`
    return `<article class="about about-minimal">
      <h1>${lettering('Lưu Kỷ Niệm')}</h1>
      <div class="bio">
        <h2>Mỗi ngăn một vòng liên kết riêng, Bản thân luôn giữ kín.</h2>
        <p>${
          !stateProxy.isLoggedIn
            ? 'Lưu trữ riêng tư từng album kỷ niệm theo ngăn Bản thân, Cặp đôi, Gia đình và Bạn thân.'
            : 'Tài khoản của bạn hiện chưa có kỷ niệm nào. Khi đăng album và lưu bút, câu chuyện của riêng bạn sẽ tự động xuất hiện tại đây.'
        }</p>
        <div class="welcome-actions">
          ${ctaHtml}
          <button type="button" class="welcome-sample-btn" data-enter-sample>Xem trang mẫu</button>
        </div>
      </div>
    </article>`
  }

  if (isSample) {
    return `<article class="about">
      <h1>${lettering('Lưu Kỷ Niệm')}</h1>
      <div class="portrait">
        ${img(IMAGES.p1, 'Người lữ hành đứng bên vách đá ngắm mặt hồ xanh ngọc.', true)}
        <img class="sticker" src="./mark.svg" alt="">
      </div>
      <div class="bio">
        <h2>Mỗi ngăn một vòng liên kết riêng, Bản thân luôn giữ kín.</h2>
        <p>Bạn vẫn có trang kỷ niệm riêng của mình. Nếu vào mục Cặp đôi và liên kết với người yêu, hai đứa chỉ nhìn thấy bài đăng của nhau trong mục Cặp đôi — mục Gia đình và Bạn thân vẫn ẩn nếu chưa liên kết riêng.</p>
        <p>Riêng mục Bản thân luôn cố định riêng tư, chỉ một mình chủ sở hữu xem được. Với các câu chuyện được chia sẻ đúng ngăn, bạn luôn có thể chủ động ẩn khỏi trang riêng mà không ảnh hưởng người khác.</p>
        <a class="action" href="#circle">Quản lý liên kết từng ngăn ${jump}</a>
      </div>
    </article>
    <section class="life spread">
      <div class="life-intro" data-enter><span>Lý do bắt đầu</span><h2>Giữ lại những ngày bình thường nhất.</h2></div>
      <div class="reel">
        <p class="copy">Chúng ta thường chỉ in ảnh vào những dịp thật lớn, rồi quên mất rằng những khoảnh khắc làm nên hạnh phúc lại chính là chuyến đi thanh xuân, đôi tay tần tảo của người thân hay tiếng cười hết cỡ bên bạn bè.</p>
        <p class="copy">Cơ chế đồng thuận giúp gia đình và bạn bè thoải mái chia sẻ mà không lo xâm phạm sự riêng tư: ai đăng người ấy giữ quyền chia sẻ, ai xem người ấy giữ quyền hiển thị trên trang mình.</p>
        <p class="copy">Khi muốn cất giữ lâu dài, bạn có thể xuất tệp sao lưu JSON gồm đầy đủ album, thành viên, liên kết và danh sách ẩn/hiện ngay trong Menu Cá nhân.</p>
      </div>
      ${photo(IMAGES.p9, 'Người cha cười rạng rỡ công kênh con nhỏ trên vai.', 'Nơi mọi câu chuyện luôn bắt đầu / Gia đình')}
    </section>
    <section class="life resume spread">
      <h2 class="big">Hành trình lưu giữ</h2>
      <span>Ba cột mốc gần nhất trong không gian lưu kỷ niệm</span>
      ${timeline
        .map(
          ([year, place, copy, ...items]) => `<div class="career" data-enter>
            <span>${year}</span>
            <h3>${place}</h3>
            <div>
              <p class="copy">${copy}</p>
              ${items
                .filter((id) => stateProxy.projects.some((p) => p.id === id))
                .map((id) => {
                  const target = stateProxy.projects.find((p) => p.id === id)
                  return `<a class="action" href="#case/${escapeHtml(id)}">${escapeHtml(target.title)} ${jump}</a>`
                })
                .join('')}
            </div>
          </div>`,
        )
        .join('')}
    </section>
    ${interview()}
    <section class="signs spread" id="signs" tabindex="-1">
      <h2 class="wide" data-enter>Góc nhỏ đời thường</h2>
      <div class="edge"><span>Ba ngăn ký ức</span><span>01 – 03</span></div>
      <div class="lineup">
        ${cornerNotes.map(([src, title, alt, note], i) => `<div>${photo(src, alt, num(i + 1) + ' / ' + title)}<p class="copy">${note}</p></div>`).join('')}
      </div>
    </section>
    ${sunday({ sampleMode: true })}
    <section class="voices spread">
      <div class="edge"><h2>Những lời thương</h2><span>Từ những người thân quanh mình</span></div>
      <div aria-live="polite">
        <blockquote>${testimonials[0][0]}</blockquote>
        <span class="source">${testimonials[0][1]}</span>
      </div>
      <div class="turns">
        <button type="button" data-quote="-1" aria-label="Lời nhắn trước">${arr}</button>
        <span>01 / 0${testimonials.length}</span>
        <button type="button" data-quote="1" aria-label="Lời nhắn tiếp theo">${arr}</button>
      </div>
    </section>${invitation(true)}`
  }

  // Real user data mode (!sampleMode && realAlbums.length > 0)
  const coverAlbum = realAlbums.find((p) => Boolean(getAlbumVisualCover(p))) || realAlbums[0]
  const realTimeline = buildRealTimelineGroups(realAlbums)
  const cornerAlbums = realAlbums.filter((p) => Boolean(getAlbumVisualCover(p))).slice(0, 3)
  const sundayItems = buildRealSundayItems(realAlbums)
  const realVoices = stateProxy.guestbookNotes
    .filter((n) => n && String(n.message || '').trim())
    .map((n) => [
      `“${String(n.message).trim()}”`,
      `${n.sender || 'Ẩn danh'}${n.relation ? ` / ${n.relation}` : ''}`,
    ])
  const countStr = (n) => String(n).padStart(2, '0')

  return `<article class="about">
    <h1>${lettering('Lưu Kỷ Niệm')}</h1>
    ${
      coverAlbum?.cover
        ? `<div class="portrait">
            <a href="#case/${escapeHtml(coverAlbum.id)}" aria-label="Mở album ${escapeHtml(coverAlbum.title)}">
              ${img(coverAlbum.cover, coverAlbum.alt || coverAlbum.title, true)}
            </a>
            <img class="sticker" src="./mark.svg" alt="">
          </div>`
        : ''
    }
    <div class="bio">
      <h2>Mỗi ngăn một vòng liên kết riêng, Bản thân luôn giữ kín.</h2>
      <p>Bạn vẫn có trang kỷ niệm riêng của mình. Nếu vào mục Cặp đôi và liên kết với người yêu, hai đứa chỉ nhìn thấy bài đăng của nhau trong mục Cặp đôi — mục Gia đình và Bạn thân vẫn ẩn nếu chưa liên kết riêng.</p>
      <p>Riêng mục Bản thân luôn cố định riêng tư, chỉ một mình chủ sở hữu xem được. Với các câu chuyện được chia sẻ đúng ngăn, bạn luôn có thể chủ động ẩn khỏi trang riêng mà không ảnh hưởng người khác.</p>
      <a class="action" href="#circle">Quản lý liên kết từng ngăn ${jump}</a>
    </div>
  </article>
  <section class="life spread">
    <div class="life-intro" data-enter><span>Lý do bắt đầu</span><h2>Giữ lại những ngày bình thường nhất.</h2></div>
    <div class="reel">
      <p class="copy">Chúng ta thường chỉ in ảnh vào những dịp thật lớn, rồi quên mất rằng những khoảnh khắc làm nên hạnh phúc lại chính là bữa cơm nhà, ly cà phê sáng hay cái nắm tay giữa trời se lạnh.</p>
      <p class="copy">Cơ chế đồng thuận giúp gia đình và bạn bè thoải mái chia sẻ mà không lo xâm phạm sự riêng tư: ai đăng người ấy giữ quyền chia sẻ, ai xem người ấy giữ quyền hiển thị trên trang mình.</p>
      <p class="copy">Khi muốn cất giữ lâu dài, bạn có thể xuất tệp sao lưu JSON gồm đầy đủ album, thành viên, liên kết và danh sách ẩn/hiện ngay trong Menu Cá nhân.</p>
    </div>
    ${
      coverAlbum?.cover
        ? `<figure data-enter>
            <a class="zoom" href="#case/${escapeHtml(coverAlbum.id)}" aria-label="Mở album ${escapeHtml(coverAlbum.title)}">
              ${img(coverAlbum.cover, coverAlbum.alt || coverAlbum.title)}<span aria-hidden="true">→</span>
            </a>
            <figcaption><a href="#case/${escapeHtml(coverAlbum.id)}">${escapeHtml(coverAlbum.title)}</a></figcaption>
          </figure>`
        : ''
    }
  </section>
  ${
    realTimeline.length
      ? `<section class="life resume spread">
          <h2 class="big">Hành trình lưu giữ</h2>
          <span>Các cột mốc theo năm từ những album của bạn</span>
          ${realTimeline
            .map(
              (group) => `<div class="career" data-enter>
                <span>${escapeHtml(group.year)}</span>
                <h3>${escapeHtml(group.heading)}</h3>
                <div>
                  <p class="copy">${escapeHtml(group.copy)}</p>
                  ${group.albums
                    .map(
                      (a) => `<a class="action" href="#case/${escapeHtml(a.id)}">${escapeHtml(a.title)} ${jump}</a>`,
                    )
                    .join('')}
                </div>
              </div>`,
            )
            .join('')}
        </section>`
      : ''
  }
  ${interview()}
  ${
    cornerAlbums.length
      ? `<section class="signs spread" id="signs" tabindex="-1">
          <h2 class="wide" data-enter>Góc nhỏ đời thường</h2>
          <div class="edge"><span>Những kỷ niệm mới nhất</span><span>01 – ${countStr(cornerAlbums.length)}</span></div>
          <div class="lineup">
            ${cornerAlbums
              .map(
                (a, i) => `<div>
                  <figure data-enter>
                    <a class="zoom" href="#case/${escapeHtml(a.id)}" aria-label="Mở album ${escapeHtml(a.title)}">
                      ${img(a.cover, a.alt || a.title)}<span aria-hidden="true">→</span>
                    </a>
                    <figcaption><a href="#case/${escapeHtml(a.id)}">${num(i + 1)} / ${escapeHtml(a.title)}</a></figcaption>
                  </figure>
                  <p class="copy">${escapeHtml(a.lead || (a.date ? MemoryStore.formatVietnameseDate(a.date) : ''))}</p>
                  <a class="action" href="#case/${escapeHtml(a.id)}">Xem kỷ niệm ${jump}</a>
                </div>`,
              )
              .join('')}
          </div>
        </section>`
      : ''
  }
  ${sunday({ items: sundayItems, sampleMode: false })}
  <section class="voices spread">
    <div class="edge"><h2>Những lời thương</h2><span>Từ sổ lưu bút của bạn</span></div>
    ${
      realVoices.length
        ? `<div aria-live="polite">
            <blockquote>${escapeHtml(realVoices[0][0])}</blockquote>
            <span class="source">${escapeHtml(realVoices[0][1])}</span>
          </div>
          ${
            realVoices.length > 1
              ? `<div class="turns">
                  <button type="button" data-quote="-1" aria-label="Lời nhắn trước">${arr}</button>
                  <span>01 / ${countStr(realVoices.length)}</span>
                  <button type="button" data-quote="1" aria-label="Lời nhắn tiếp theo">${arr}</button>
                </div>`
              : ''
          }`
        : `<div>
            <p class="copy">Chưa có lời lưu bút nào. Hãy mở sổ lưu bút để viết dòng đầu tiên của riêng bạn.</p>
            <a class="action" href="#contact">Viết lưu bút ${jump}</a>
          </div>`
    }
  </section>${invitation(true)}`
}

function renderGuestbookCards(notes) {
  if (!notes.length) {
    return '<p class="copy">Chưa có lời lưu bút nào. Hãy là người đầu tiên viết vài dòng yêu thương nhé!</p>'
  }
  return notes
    .map(
      (n) => `<article class="note-card">
        <div>
          <div class="note-card-top">
            <span>${escapeHtml(n.relation)}</span>
            <span>${escapeHtml(n.dateLabel || '')}</span>
          </div>
          <p>${escapeHtml(n.message)}</p>
        </div>
        <div class="note-card-foot">
          <strong>${escapeHtml(n.sender)}</strong>
          ${
            stateProxy.sampleMode
              ? '<span class="folio">Lưu bút mẫu</span>'
              : `<button type="button" class="note-del-btn" data-del-note="${escapeHtml(n.id)}">Xóa</button>`
          }
        </div>
      </article>`,
    )
    .join('')
}

function contact(notes = []) {
  return `<article class="contact">
    <h1>${lettering('Lưu bút!')}</h1>
    <div class="mail">
      <div>
        <h2>Gửi vài dòng cho tụi mình</h2>
        <p>Viết một lời chúc, một kỷ niệm đáng nhớ hay lời nhắn gửi đến bản thân tương lai, người thương và gia đình. Mỗi tấm bưu thiếp đều được lưu lại ngay bên dưới.</p>
        <p class="sample">Mẹo nhỏ: Nhấn vào con tem trên bưu thiếp để đổi sang hình tem Đà Lạt, Hoa Đào, Biển Xanh hoặc Cơm Nhà.</p>
      </div>
      <form class="postcard" data-guestbook-form>
        <div class="edge">
          <h2>Bưu thiếp kỷ niệm</h2>
          <button type="button" class="stamp" data-stamp aria-label="${stamps[0][1]}. Nhấn để đổi tem">
            <img src="${stampSvgData(0)}" alt="${stamps[0][1]}" />
          </button>
        </div>
        <label>Tên người gửi
          <input required name="sender" maxlength="70" autocomplete="name" value="${escapeHtml(getMemberById(stateProxy.activeMemberId).name)}" placeholder="Ví dụ: An, Bình, Chi…" />
        </label>
        <label>Mối quan hệ / Ngăn lưu bút
          <select name="relation">
            <option>Gia đình</option>
            <option>Người thương</option>
            <option>Gửi tương lai</option>
            <option>Bạn thân</option>
          </select>
        </label>
        <label>Lời nhắn
          <textarea name="note" rows="4" maxlength="850" required placeholder="Viết vài dòng kỷ niệm thật ấm áp…"></textarea>
        </label>
        <div class="edge">
          <button type="submit" class="action">Ghim lên sổ lưu bút ${jump}</button>
        </div>
        <span role="status"></span>
      </form>
    </div>
    <section class="saved-notes">
      <div class="saved-notes-head">
        <h2>Những dòng đã lưu (${num(notes.length)})</h2>
      </div>
      <div class="notes-grid" data-notes-grid>${renderGuestbookCards(notes)}</div>
    </section>
  </article><footer><a href="#work">${grid} Về trang chủ</a><a href="#post">+ Tạo mới ${jump}</a></footer>`
}


  return {
    markSvg,
    smile,
    jump,
    aboutLink,
    stampSvgData,
    stamps,
    img,
    invitation,
    filterAlbumsList,
    renderHiddenDrawer,
    formatCardDateTime,
    getAlbumSlides,
    renderPrintsGrid,
    homeSpreads,
    photo,
    study,
    timeline,
    testimonials,
    cornerNotes,
    about,
    renderGuestbookCards,
    contact,
  }
}
