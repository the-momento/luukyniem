// ES Module feature: portfolio (bộ điều phối chính Lưu Kỷ Niệm — không dùng biến toàn cục window.*).
import { generateSecureId } from '../../core/crypto.js'
import { escapeHtml, sanitizeUrl } from '../../core/dom.js'
import { enforceActionGuard } from '../../core/guard.js'
import {
  buildYouTubeEmbedUrl,
  captureVideoPoster,
  inferMediaType,
  isVideoLikeType,
} from '../../core/media.js'

export function init(context) {
  const MemoryStore = context.storage
  const get = (name) => context.getFeature(name) || {}
  const proj = () => get('projects')
  const thm = () => get('themes')
  const spr = () => get('spreads')
  const cir = () => get('circle')
  const stu = () => get('studio')

  const CATEGORY_MAP = new Proxy({}, { get: (_, k) => (proj().CATEGORY_MAP || {})[k] })
  const SHARED_SCOPES = proj().SHARED_SCOPES || ['couple', 'family', 'friends', 'pets']
  const PALETTES = proj().PALETTES || [{ id: 'terracotta', name: 'Cam gạch', surface: '#ff5b36', color: '#14110f' }]
  const seedMembers = []
  const seedLinks = []
  const seedAlbums = []
  const seedGuestbook = []
  const quickCards = proj().quickCards || []

  const lettering = (t) => context.callFeature('letters', 'lettering', (x) => escapeHtml(x), t)
  const MAX_VISIBLE_TIMERS = thm().MAX_VISIBLE_TIMERS ?? 1
  const getThemeDef = (...a) => context.callFeature('themes', 'getThemeDef', () => ({ id: 'poster', name: 'Poster Đậm', surface: '#000000', color: '#ffffff', keepDynamicAlbumColors: true }), ...a)
  const getActiveThemeId = (...a) => context.callFeature('themes', 'getActiveThemeId', 'poster', ...a)
  const getMemberAppearance = (...a) => context.callFeature('themes', 'getMemberAppearance', () => ({ bgOverlay: 0.48, bgBlur: 0, customSurface: '', customColor: '', titleScale: 100, audioVolume: 0.6, audioLoop: true, timers: [], timerStyle: 'flip', sortOrder: 'newest', particlesEnabled: false, particleType: 'petals', particleDensity: 45 }), ...a)
  const toLocalDatetimeInput = (...a) => context.callFeature('themes', 'toLocalDatetimeInput', '', ...a)
  const getTimerParts = (...a) => context.callFeature('themes', 'getTimerParts', () => ({ d: '00', h: '00', m: '00', s: '00', sub: '', reached: false, modeLabel: '' }), ...a)
  const renderClockUnits = (...a) => context.callFeature('themes', 'renderClockUnits', '', ...a)
  const applyThemeToDocument = (...a) => context.callFeature('themes', 'applyThemeToDocument', () => ({ id: 'poster', surface: '#0d0d0d', color: '#f5f5f5', keepDynamicAlbumColors: false }), ...a)
  const applyCustomAppearance = (...a) => context.callFeature('themes', 'applyCustomAppearance', null, ...a)
  const getPresetTracks = () => thm().PRESET_TRACKS || []
  const getParticleTypes = () => thm().PARTICLE_TYPES || []
  const getMoodPresets = () => thm().MOOD_PRESETS || []
  const normalizeAlbumStyle = (src = {}) => {
    const moodRaw = String(src.mood || '').trim().toLowerCase()
    const sizeRaw = String(src.textSize || '').trim().toLowerCase()
    const fontRaw = String(src.fontStyle || '').trim().toLowerCase()
    const ovNum = Number(src.bgOverlay)
    const blNum = Number(src.bgBlur)
    return {
      mood: ['romance', 'nostalgia', 'summer', 'minimal', 'midnight'].includes(moodRaw) ? moodRaw : '',
      textSize: ['sm', 'md', 'lg'].includes(sizeRaw) ? sizeRaw : 'md',
      fontStyle: ['editorial', 'modern', 'hand'].includes(fontRaw) ? fontRaw : 'editorial',
      bgOverlay:
        src.bgOverlay !== '' && src.bgOverlay !== null && src.bgOverlay !== undefined && Number.isFinite(ovNum)
          ? Math.max(0, Math.min(85, Math.round(ovNum)))
          : 48,
      bgBlur:
        src.bgBlur !== '' && src.bgBlur !== null && src.bgBlur !== undefined && Number.isFinite(blNum)
          ? Math.max(0, Math.min(16, Math.round(blNum)))
          : 0,
    }
  }
  const decodeAlbumStyleCfgLocal = (raw = '') => {
    const str = String(raw || '').trim()
    if (!str) return normalizeAlbumStyle({})
    const out = {}
    for (const part of str.slice(0, 120).split('|')) {
      const idx = part.indexOf(':')
      if (idx <= 0) continue
      const k = part.slice(0, idx).trim()
      const v = part.slice(idx + 1).trim()
      if (k === 'm') out.mood = v
      else if (k === 's') out.textSize = v
      else if (k === 'f') out.fontStyle = v
      else if (k === 'o') out.bgOverlay = v
      else if (k === 'b') out.bgBlur = v
    }
    return normalizeAlbumStyle(out)
  }
  const encodeAlbumStyleCfgLocal = (src = {}) => {
    const s = normalizeAlbumStyle(src)
    const parts = []
    if (s.mood) parts.push(`m:${s.mood}`)
    if (s.textSize !== 'md') parts.push(`s:${s.textSize}`)
    if (s.fontStyle !== 'editorial') parts.push(`f:${s.fontStyle}`)
    if (s.bgOverlay !== 48) parts.push(`o:${s.bgOverlay}`)
    if (s.bgBlur !== 0) parts.push(`b:${s.bgBlur}`)
    return parts.join('|').slice(0, 120)
  }
  const isPresetAudioUrl = (url) => Boolean(context.callFeature('themes', 'isPresetAudioUrl', false, url))
  const unlockPresetAudio = () => context.callFeature('themes', 'unlockPresetAudio', false)
  const playPresetTrack = (...a) => context.callFeature('themes', 'playPresetTrack', false, ...a)
  const stopPresetTrack = () => context.callFeature('themes', 'stopPresetTrack', null)
  const setPresetTrackVolume = (v) => context.callFeature('themes', 'setPresetTrackVolume', null, v)
  const getActivePresetTrackId = () => context.callFeature('themes', 'getActivePresetTrackId', '')
  const getColorSchemePref = () => context.callFeature('themes', 'getColorSchemePref', () => {
    try {
      const s = globalThis.localStorage?.getItem('lkn_color_scheme')
      return s === 'light' || s === 'system' ? s : 'dark'
    } catch {
      return 'dark'
    }
  })
  const applyColorScheme = (pref) => context.callFeature('themes', 'applyColorScheme', () => {
    const safe = pref === 'light' || pref === 'system' ? pref : 'dark'
    const isLight = safe === 'light' || (safe === 'system' && globalThis.matchMedia?.('(prefers-color-scheme: light)').matches)
    const resolved = isLight ? 'light' : 'dark'
    try { globalThis.localStorage?.setItem('lkn_color_scheme', safe) } catch {}
    document.documentElement.dataset.colorSchemePref = safe
    document.documentElement.dataset.colorScheme = resolved
    return {
      pref: safe,
      resolved,
      palette: isLight
        ? { scheme: 'light', surface: '#f8f6f0', elevated: '#ffffff', color: '#141414', metaColor: '#f8f6f0' }
        : { scheme: 'dark', surface: '#0d0d0d', elevated: '#121212', color: '#f5f5f5', metaColor: '#0d0d0d' },
    }
  }, pref)

  const markSvg = (...a) => context.callFeature('spreads', 'markSvg', './mark.svg', ...a)
  const smile = spr().smile || ''
  const jump = spr().jump || '<span class="up"></span>'
  const filterAlbumsList = (...a) => context.callFeature('spreads', 'filterAlbumsList', (list) => list, ...a)
  const renderHiddenDrawer = () => context.callFeature('spreads', 'renderHiddenDrawer', '')
  const renderPrintsGrid = (...a) => context.callFeature('spreads', 'renderPrintsGrid', '', ...a)
  const homeSpreads = () => context.callFeature('spreads', 'homeSpreads', '')
  const study = (...a) => context.callFeature('spreads', 'study', '', ...a)
  const about = () => context.callFeature('spreads', 'about', '')
  const renderGuestbookCards = (...a) => context.callFeature('spreads', 'renderGuestbookCards', '', ...a)
  const contact = (...a) => context.callFeature('spreads', 'contact', '', ...a)
  const testimonials = spr().testimonials || []

  const getMemberById = (id) =>
    context.callFeature(
      'circle',
      'getMemberById',
      () =>
        members.find((m) => m.id === id) ||
        members[0] || {
          id: id || context.state?.currentUser?.memberId || 'owner',
          code: (context.state?.currentUser?.displayName || 'B').trim().charAt(0).toUpperCase(),
          name: context.state?.currentUser?.displayName || 'Bạn',
          role: 'Chủ trang',
        },
      id,
    )
  const getMemberDisplay = (id) => context.callFeature('circle', 'getMemberDisplay', () => { const m = getMemberById(id); return m.name + ' (' + m.code + ')' }, id)
  const getScopeMembersLinked = (sc, id) => context.callFeature('circle', 'getScopeMembersLinked', [], sc, id)
  const getScopeLabel = (sc) => context.callFeature('circle', 'getScopeLabel', () => CATEGORY_MAP[sc] || sc, sc)
  const renderTopMenuDrawerContent = () => context.callFeature('circle', 'renderTopMenuDrawerContent', '')
  const renderCirclePage = () => context.callFeature('circle', 'renderCirclePage', '<section class="lost"><h1>Tính năng Liên kết đang tắt</h1><a href="#work" class="action">Quay về trang chủ →</a></section>')

  const studioState = new Proxy({}, {
    get(_, k) { return stu().getState?.()?.[k] },
    set(_, k, v) { if (stu().setState) stu().setState({ [k]: v }); return true },
  })
  const resetStudioCreate = (...a) => context.callFeature('studio', 'resetStudioCreate', null, ...a)
  const loadAlbumIntoStudio = (...a) => context.callFeature('studio', 'loadAlbumIntoStudio', null, ...a)
  const getReusableSharedPhotos = () => context.callFeature('studio', 'getReusableSharedPhotos', [])
  const renderStudioPage = () => context.callFeature('studio', 'renderStudioPage', '<section class="lost"><h1>Tính năng Đăng ảnh đang tắt</h1><a href="#work" class="action">Quay về trang chủ →</a></section>')
  const syncStudioPreview = () => context.callFeature('studio', 'syncStudioPreview', null)
  const syncStudioUploadList = () => context.callFeature('studio', 'syncStudioUploadList', null)
  const syncSharedPicker = () => context.callFeature('studio', 'syncSharedPicker', null)
  const handleStudioFiles = (...a) => context.callFeature('studio', 'handleStudioFiles', null, ...a)
  const addExternalVideoUrl = (...a) => context.callFeature('studio', 'addExternalVideoUrl', false, ...a)
  const showStudioToast = (...a) => context.callFeature('studio', 'showStudioToast', null, ...a)
  const bindFloatingSubmit = () => context.callFeature('studio', 'bindFloatingSubmit', null)
  const syncFloatingSubmit = () => context.callFeature('studio', 'syncFloatingSubmit', null)
  const teardownFloatingSubmit = () => context.callFeature('studio', 'teardownFloatingSubmit', null)

  let started = false

// Main application controller for Lưu Kỷ Niệm (Linked Multi-Member Memory Book).
let allAlbums = []
let userAlbums = []
let userGuestbookNotes = []
let sampleMode = false
let prevHashBeforeSample = '#work'
let userMembers = []
let userMemberLinks = []
let userActiveMemberId = ''
let sampleActiveMemberId = ''
let members = []
let memberLinks = []
let hiddenMap = {}
let themesMap = {}
let memberPrefsMap = {}
let activeMemberId = ''
let activeBgDataUrl = null

function getSampleMembersInMemory() {
  const list = proj().seedMembers
  return Array.isArray(list) ? list.map((m) => structuredClone(m)) : []
}

function getSampleLinksInMemory() {
  const list = proj().seedLinks
  return Array.isArray(list) ? list.map((l) => structuredClone(l)) : []
}

function syncActiveDataset() {
  if (sampleMode) {
    allAlbums = typeof MemoryStore.getSampleAlbums === 'function' ? MemoryStore.getSampleAlbums() : []
    guestbookNotes = typeof MemoryStore.getSampleGuestbook === 'function' ? MemoryStore.getSampleGuestbook() : []
    members = getSampleMembersInMemory()
    memberLinks = getSampleLinksInMemory()
    activeMemberId =
      sampleActiveMemberId && members.some((m) => m.id === sampleActiveMemberId)
        ? sampleActiveMemberId
        : members[0]?.id || 'member-a'
  } else {
    allAlbums = userAlbums
    guestbookNotes = userGuestbookNotes
    members = userMembers
    memberLinks = userMemberLinks
    activeMemberId = userActiveMemberId
  }
}

function isOwnedByCurrentMember(album) {
  if (!album) return false
  const ownerId = album.ownerId
  if (!ownerId) return false
  if (ownerId === activeMemberId) return true
  const currentUid = context.state?.currentUser?.uid
  return Boolean(currentUid && ownerId === currentUid)
}

async function hydrateLoadedAlbums(list) {
  if (typeof MemoryStore.hydrateAlbumsMedia !== 'function') return Array.isArray(list) ? list : []
  return MemoryStore.hydrateAlbumsMedia(list)
}

let quickUploadWarning = ''
let syncStatusText = ''
let syncStatusTimer = 0

function setSyncStatus(text = '', autoClearMs = 0) {
  syncStatusText = String(text || '')
  if (syncStatusTimer) {
    clearTimeout(syncStatusTimer)
    syncStatusTimer = 0
  }
  const existingBar = document.querySelector('[data-sync-status-bar]')
  if (existingBar) {
    const label = existingBar.querySelector('span')
    if (syncStatusText) {
      if (label) label.textContent = syncStatusText
    } else {
      existingBar.remove()
    }
  }
  if (syncStatusText && autoClearMs > 0) {
    syncStatusTimer = setTimeout(() => {
      syncStatusText = ''
      syncStatusTimer = 0
      document.querySelector('[data-sync-status-bar]')?.remove()
    }, autoClearMs)
  }
}

function renderSyncWarningBanner() {
  if (sampleMode) return ''
  const user = context.state?.currentUser || null
  if (user?.authExpired) {
    return `<div class="sample-mode-banner" role="status">
      <span>Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục đồng bộ giữa các thiết bị.</span>
      <button type="button" data-open-auth="login">Đăng nhập lại</button>
    </div>`
  }
  if (!user || !user.isCloud) {
    return `<div class="sample-mode-banner" role="status">
      <span>Đang lưu tạm trên trình duyệt này. Đăng nhập để lưu trữ vĩnh viễn trên nhiều thiết bị.</span>
      <button type="button" data-open-auth="login">Đăng nhập</button>
    </div>`
  }
  if (syncStatusText) {
    return `<div class="sample-mode-banner" role="status" data-sync-status-bar>
      <span>${escapeHtml(syncStatusText)}</span>
    </div>`
  }
  return ''
}

function renderSampleBanner() {
  if (!sampleMode) return ''
  const isGuest = !context.state?.currentUser
  return `<div class="sample-mode-banner is-sample-preview" role="status" data-sample-preview-bar>
    <span class="sample-bar-label">Bạn đang xem <strong>Trang Mẫu</strong></span>
    <div class="sample-bar-actions">
      ${
        isGuest
          ? '<button type="button" class="sample-bar-btn is-cta" data-try-create-post>Tạo trang của riêng bạn</button>'
          : ''
      }
      <button type="button" class="sample-bar-btn is-exit" data-exit-sample>Thoát trang mẫu</button>
    </div>
  </div>`
}

function enterSampleMode() {
  if (!sampleMode) {
    const h = globalThis.location?.hash || ''
    prevHashBeforeSample =
      h && h !== '#post' && h !== '#edit' && h !== '#circle' ? h : '#work'
  }
  sampleMode = true
  sampleActiveMemberId = ''
  current = 0
  homeFilter = 'all'
  indexFilter = 'all'
  indexQuery = ''
  quote = 0
  document.body?.classList.add('is-sample-preview')
  syncActiveDataset()
  refreshProjects()
}
const DEFAULT_HERO_BG = './pic/anh1.jpg'
const HIDE_DEFAULT_BG_KEY = 'lkn_hide_default_bg_v1'

function isDefaultBgHidden() {
  try {
    return globalThis.localStorage?.getItem(HIDE_DEFAULT_BG_KEY) === '1'
  } catch {
    return false
  }
}

function setDefaultBgHidden(hidden) {
  try {
    if (hidden) globalThis.localStorage?.setItem(HIDE_DEFAULT_BG_KEY, '1')
    else globalThis.localStorage?.removeItem(HIDE_DEFAULT_BG_KEY)
  } catch {
    // ignore
  }
}
let activeAudioRec = null
let activeAudioUrl = ''
let isAudioPlaying = false
let isTopMenuOpen = false
let openMenuSections = new Set()
let editingTimerId = null
let timerNotice = ''
let timerTickHandle = 0
let guestbookNotes = []

const bgAudioEl = document.getElementById('bg-audio')
const milestoneBarEl = document.querySelector('[data-milestone-bar]')
const topMenuDrawer = document.querySelector('[data-top-menu-drawer]')
const topMenuBackdrop = document.querySelector('[data-menu-backdrop]')
const caseFabEl = document.querySelector('[data-case-fab]')
let caseFabTouchTimer = 0

function getAlbumTimestamp(album) {
  if (album?.date) {
    const ms = new Date(album.date).getTime()
    if (!Number.isNaN(ms)) return ms
  }
  if (album?.year) {
    const ms = new Date(`${album.year}-01-01`).getTime()
    if (!Number.isNaN(ms)) return ms
  }
  return Number(album?.createdAt || 0)
}

function getActiveSortOrder() {
  return memberPrefsMap?.[activeMemberId]?.sortOrder === 'oldest' ? 'oldest' : 'newest'
}

function sortAlbumsByTime(list, order = 'newest') {
  const dir = order === 'oldest' ? 1 : -1
  return [...list].sort((a, b) => {
    const diff = getAlbumTimestamp(a) - getAlbumTimestamp(b)
    if (diff !== 0) return diff * dir
    return (Number(a.createdAt || 0) - Number(b.createdAt || 0)) * dir
  })
}

function getAccessibleAlbums() {
  if (sampleMode) return allAlbums
  return allAlbums.filter((a) => MemoryStore.canMemberAccessAlbum(a, activeMemberId, memberLinks))
}

function getFeaturedAlbumMap() {
  const raw = memberPrefsMap?.[activeMemberId]?.featuredAlbumByCategory
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
}

function getFeaturedAlbumForFilter(list, filter = 'all', map = getFeaturedAlbumMap()) {
  if (!Array.isArray(list) || !list.length) return null
  if (['solo', 'couple', 'family', 'friends', 'pets'].includes(filter)) {
    const pinnedId = map[filter]
    const pinned = pinnedId ? list.find((a) => a?.id === pinnedId && a?.cover) : null
    if (pinned) return pinned
    return list.find((a) => a?.category === filter && a?.cover) || list.find((a) => a?.cover) || list[0]
  }
  const pinnedIds = Object.values(map).filter(Boolean)
  for (const id of pinnedIds) {
    const matched = list.find((a) => a?.id === id && a?.cover)
    if (matched) return matched
  }
  return list.find((a) => a?.cover) || list[0]
}

function getVisibleAlbums() {
  if (sampleMode) return sortAlbumsByTime(allAlbums, getActiveSortOrder())
  const visible = getAccessibleAlbums().filter(
    (a) => !MemoryStore.isAlbumHiddenForMember(a.id, activeMemberId, hiddenMap),
  )
  const sorted = sortAlbumsByTime(visible, getActiveSortOrder())
  const featured = getFeaturedAlbumForFilter(sorted, 'all')
  if (featured && sorted[0]?.id !== featured.id) {
    return [featured, ...sorted.filter((a) => a.id !== featured.id)]
  }
  return sorted
}

// `projects` always represents the currently visible albums on the active member's page.
let projects = getVisibleAlbums()

function refreshProjects() {
  projects = getVisibleAlbums()
  if (current >= projects.length) current = 0
}

const main = document.querySelector('main')
const viewer = document.querySelector('dialog')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const num = (n) => String(n).padStart(2, '0')
const arr =
  '<svg class="arr" viewBox="0 0 42 27" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M0 13.5H39M26 1l13 12.5L26 26"/></svg>'
const grid =
  '<svg width="17" height="17" viewBox="0 0 17 17" fill="currentColor" aria-hidden="true"><path d="M0 0h7v7H0zM10 0h7v7h-7zM0 10h7v7H0zM10 10h7v7h-7z"/></svg>'
const footer = `<footer><a href="#work">Về trang chủ</a><a href="#post">+ Tạo mới <span class="up"></span></a></footer>`

let current = 0
let homeFilter = 'all'
let indexFilter = 'all'
let indexQuery = ''
let circleScope = 'couple'
let circleTab = 'friends'
let ownerPreviewAlbum = null
let showHiddenPanel = false
let page
let transition
let lastHash
let saving
let lastSaved = 0
let photos = []
let position = 0
let quote = 0
let sign = 0
let chapters = []

const headerEl = document.querySelector('header')
const brandLinkEl = document.querySelector('[data-brand]')
const brandMoonEl = document.querySelector('[data-brand-moon]')
const brandLabelEl = document.querySelector('[data-brand-label]')

function updateBrandMetrics() {
  if (!headerEl || !brandLabelEl || !brandMoonEl) return
  const rootStyle = getComputedStyle(document.documentElement)
  const logoSz = parseFloat(rootStyle.getPropertyValue('--logo-sz')) || 36
  const gap = parseFloat(rootStyle.getPropertyValue('--brand-gap')) || 10
  const compactScale = parseFloat(rootStyle.getPropertyValue('--label-compact-scale')) || 0.56
  const labelW = brandLabelEl.scrollWidth || brandLabelEl.getBoundingClientRect().width || 96
  const compactLabelW = labelW * compactScale
  const stackCx = Math.max(logoSz / 2, compactLabelW / 2)
  const fullW = Math.ceil(logoSz + gap + labelW + 4)
  const compactW = Math.ceil(Math.max(logoSz, compactLabelW) + 4)
  headerEl.style.setProperty('--brand-full-w', `${fullW}px`)
  headerEl.style.setProperty('--brand-compact-w', `${compactW}px`)
  headerEl.style.setProperty('--stack-shift-x', `${(stackCx - logoSz / 2).toFixed(2)}px`)
  headerEl.style.setProperty('--label-expanded-x', `${(logoSz + gap).toFixed(2)}px`)
  headerEl.style.setProperty('--label-compact-x', `${(stackCx - labelW / 2).toFixed(2)}px`)
}

let isHeaderCompact = false
function syncHeaderCompactState() {
  if (!headerEl) return
  const y = window.scrollY || document.documentElement.scrollTop || 0
  const next = isHeaderCompact ? y > 10 : y > 28
  if (next === isHeaderCompact) return
  isHeaderCompact = next
  headerEl.classList.toggle('is-compact', next)
}

window.addEventListener('scroll', syncHeaderCompactState, { passive: true })
window.addEventListener('resize', () => {
  updateBrandMetrics()
  syncHeaderCompactState()
})
if (document.fonts?.ready) {
  document.fonts.ready.then(updateBrandMetrics)
}

function updateBrandLabel() {
  if (!brandLabelEl) return
  brandLabelEl.textContent = 'Lưu Kỷ Niệm'
  updateBrandMetrics()
  syncHeaderCompactState()
}

// Device-aware slow 3-second lunar phase illumination:
// - PC (mouse): hover slides shadow circle aside over 3.0s cubic-bezier(0.25, 0.1, 0.25, 1) -> full #f7e8a6 moon.
// - Touch/Mobile: press-and-hold (>150ms) slides shadow aside over 3.0s; releasing eases smoothly back to crescent.
let moonHolding = false
let moonHoldTimer = 0
let moonDidLongPress = false

function updateMoonGlowOrigin() {
  if (!brandMoonEl) return
  const r = brandMoonEl.getBoundingClientRect()
  const cx = r.left + r.width / 2
  const cy = r.top + r.height / 2
  const root = document.documentElement
  root.style.setProperty('--glow-x', `${cx.toFixed(1)}px`)
  root.style.setProperty('--glow-y', `${cy.toFixed(1)}px`)
}

function setMoonWaxing(active) {
  const root = document.documentElement
  if (active) updateMoonGlowOrigin()
  root.classList.toggle('is-moon-waxing', Boolean(active))
  root.classList.toggle('is-moon-glowing', Boolean(active))
}

function startMoonHover(e) {
  if (e.pointerType !== 'mouse') return
  setMoonWaxing(true)
}

function stopMoonHover(e) {
  if (e && e.pointerType && e.pointerType !== 'mouse') return
  setMoonWaxing(false)
}

function startMoonHold(e) {
  if (e.pointerType === 'mouse') return
  moonHolding = true
  moonDidLongPress = false
  if (moonHoldTimer) clearTimeout(moonHoldTimer)
  moonHoldTimer = setTimeout(() => {
    if (!moonHolding) return
    moonDidLongPress = true
    setMoonWaxing(true)
  }, 150)
}

function releaseMoonHold() {
  if (moonHoldTimer) {
    clearTimeout(moonHoldTimer)
    moonHoldTimer = 0
  }
  if (!moonHolding) return
  moonHolding = false
  setMoonWaxing(false)
}

let scrollAnimRaf = 0

function cancelSmoothScroll() {
  if (scrollAnimRaf) {
    cancelAnimationFrame(scrollAnimRaf)
    scrollAnimRaf = 0
  }
}

function smoothScrollToY(targetY, { onDone } = {}) {
  cancelSmoothScroll()
  const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
  const clampedTarget = Math.max(0, Math.min(maxY, targetY))
  const startY = window.scrollY || 0
  const distance = clampedTarget - startY
  if (Math.abs(distance) < 4 || reduced.matches) {
    window.scrollTo({ top: clampedTarget, behavior: 'instant' })
    syncHeaderCompactState()
    if (onDone) onDone()
    return
  }
  const duration = Math.min(680, Math.max(360, 260 + Math.sqrt(Math.abs(distance)) * 9))
  const startTime = performance.now()
  const easeOutQuart = (t) => 1 - Math.pow(1 - t, 3.8)

  const step = (now) => {
    const progress = Math.min(1, (now - startTime) / duration)
    const y = startY + distance * easeOutQuart(progress)
    window.scrollTo({ top: y, behavior: 'instant' })
    syncHeaderCompactState()
    if (progress < 1) {
      scrollAnimRaf = requestAnimationFrame(step)
    } else {
      scrollAnimRaf = 0
      window.scrollTo({ top: clampedTarget, behavior: 'instant' })
      syncHeaderCompactState()
      if (onDone) onDone()
    }
  }
  scrollAnimRaf = requestAnimationFrame(step)
}

window.addEventListener('wheel', cancelSmoothScroll, { passive: true })
window.addEventListener('touchstart', cancelSmoothScroll, { passive: true })
window.addEventListener(
  'keydown',
  (e) => {
    if (
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown' ||
      e.key === 'PageUp' ||
      e.key === 'PageDown' ||
      e.key === 'Home' ||
      e.key === 'End' ||
      e.key === ' '
    ) {
      cancelSmoothScroll()
    }
  },
  { passive: true },
)

if (brandLinkEl) {
  brandLinkEl.addEventListener('pointerenter', startMoonHover)
  brandLinkEl.addEventListener('pointerleave', (e) => {
    stopMoonHover(e)
    releaseMoonHold()
  })
  brandLinkEl.addEventListener('pointerdown', startMoonHold)
  brandLinkEl.addEventListener('pointerup', releaseMoonHold)
  brandLinkEl.addEventListener('pointercancel', releaseMoonHold)
  brandLinkEl.addEventListener('contextmenu', (e) => {
    if (moonHolding || moonDidLongPress) e.preventDefault()
  })
  brandLinkEl.addEventListener('click', (e) => {
    if (moonDidLongPress) {
      e.preventDefault()
      moonDidLongPress = false
      return
    }
    e.preventDefault()
    moonHolding = false
    if (moonHoldTimer) {
      clearTimeout(moonHoldTimer)
      moonHoldTimer = 0
    }
    setMoonWaxing(false)
    const currentRoute = location.hash.slice(1) || 'work'
    if (currentRoute === 'work') {
      smoothScrollToY(0)
    } else {
      const goHome = () => {
        history.pushState({}, '', '#work')
        changePage()
        syncHeaderCompactState()
      }
      if ((window.scrollY || 0) > 12) {
        smoothScrollToY(0, { onDone: goHome })
      } else {
        goHome()
      }
    }
  })
  window.addEventListener('pointerup', releaseMoonHold)
  window.addEventListener('blur', () => {
    setMoonWaxing(false)
    releaseMoonHold()
  })
}

function work() {
  const total = projects.length
  if (!total) {
    if (!sampleMode && userAlbums.length === 0) {
      const isGuestTrial = !context.state?.currentUser
      if (isGuestTrial) {
        return `<section class="empty-book-welcome guest-welcome-screen" aria-label="Chào mừng đến với Lưu Kỷ Niệm">
          <div class="welcome-inner">
            <h1>LƯU GIỮ TRỌN VẸN TỪNG KHOẢNH KHẮC</h1>
            <div class="welcome-actions">
              <a href="#post" class="empty-book-cta">Tạo trang của riêng bạn</a>
              <button type="button" class="welcome-sample-btn" data-enter-sample>Xem trang mẫu</button>
            </div>
          </div>
        </section>`
      }
      const ownerName = getMemberById(activeMemberId)?.name || 'bạn'
      return `<section class="empty-book-welcome" aria-label="Bắt đầu Lưu Kỷ Niệm">
        <div class="welcome-inner">
          <h1>Chào ${escapeHtml(ownerName)}</h1>
          <p class="copy">Chưa có kỷ niệm nào. Hãy bắt đầu lưu giữ bức ảnh đầu tiên.</p>
          <div class="welcome-actions">
            <a href="#post" class="empty-book-cta">+ Tạo kỷ niệm đầu tiên</a>
            <button type="button" class="welcome-sample-btn" data-enter-sample>Xem trang mẫu</button>
          </div>
        </div>
      </section>`
    }
    return `${renderSampleBanner()}${renderHiddenDrawer()}<section class="lost">
      <h1>Chưa có câu chuyện nào đang hiện</h1>
      <p class="copy">Bạn có thể đăng kỷ niệm mới, mở lại các câu chuyện đang ẩn hoặc kết nối thêm bạn bè trong mục Liên kết.</p>
      <a href="#post" class="action">+ Đăng kỷ niệm ngay <span class="up"></span></a>
    </section>`
  }
  return `${renderSampleBanner()}${renderSyncWarningBanner()}<section class="gallery" aria-label="Album kỷ niệm nổi bật" aria-roledescription="carousel">
    <a class="slide"></a>
    <div class="controls">
      <div class="left-controls">
        <button type="button" data-more>Khám phá ↓</button>
      </div>
      <div class="film">
        <button type="button" aria-label="Kỷ niệm trước" data-dir="-1">${arr}</button>
        ${projects
          .slice(0, 7)
          .map(
            (p, i) => `<button type="button" class="thumb" aria-label="Xem ${escapeHtml(p.title)}" data-pos="${i}"><img src="${escapeHtml(sanitizeUrl(p.cover))}" alt=""></button>`,
          )
          .join('')}
        <button type="button" aria-label="Kỷ niệm tiếp theo" data-dir="1">${arr}</button>
      </div>
      <div class="count"><span></span><i></i>${num(total)}</div>
    </div>
    <span class="sr" role="status"></span>
  </section>${homeSpreads()}`
}

function select(pos, dir = 1) {
  const total = projects.length
  if (!total) return
  current = (pos + total) % total
  const p = projects[current]
  const slide = main.querySelector('.slide')
  if (!slide) return
  history.replaceState({ ...history.state, current }, '')
  const previous = slide.querySelector('.cover')
  slide.href = '#case/' + p.id
  slide.classList.toggle('reverse', dir < 0)
  const catText = p.categoryLabel || CATEGORY_MAP[p.category] || 'Kỷ niệm'
  const ownerNote =
    isOwnedByCurrentMember(p)
      ? `Của ${getMemberDisplay(activeMemberId)}`
      : `Từ ${getMemberDisplay(p.ownerId)}`
  slide.innerHTML = `<div class="frame"><img class="cover" src="${escapeHtml(sanitizeUrl(p.cover))}" alt="${escapeHtml(p.alt || p.title)}" fetchpriority="high"></div>
    <h1>${lettering(p.title)}</h1>
    <div class="meta">
      <span class="meta-left"><span>${escapeHtml(catText)} · ${escapeHtml(ownerNote)}</span><span>${escapeHtml(p.date ? MemoryStore.formatVietnameseDate(p.date) : p.year)} · ${escapeHtml(p.location || 'Việt Nam')}</span></span>
      <span class="action">Xem album <span class="up"></span></span>
    </div>`
  if (previous && !reduced.matches) {
    previous.removeAttribute('class')
    previous.alt = ''
    const frame = slide.querySelector('.frame')
    frame.prepend(previous)
    frame.classList.add('changing')
    frame
      .querySelector('.cover')
      .addEventListener('animationend', () => previous.remove(), { once: true })
  }
  main.querySelectorAll('.thumb').forEach((el, i) => el.setAttribute('aria-pressed', i === current))
  const countSpan = main.querySelector('.count span')
  const countBar = main.querySelector('.count i')
  const liveStatus = main.querySelector('.gallery [role=status]')
  if (countSpan) countSpan.textContent = num(current + 1)
  if (countBar) countBar.style.setProperty('--fill', (current + 1) / total)
  if (liveStatus) liveStatus.textContent = `${p.title} — ${current + 1} / ${total}`
}

function renderIndexRows() {
  const q = indexQuery.trim().toLowerCase()
  const list = filterAlbumsList(projects, indexFilter).filter((p) => {
    if (!q) return true
    return [
      p.title,
      p.location,
      p.people,
      String(p.year),
      p.categoryLabel,
      getMemberDisplay(p.ownerId),
    ]
      .join(' ')
      .toLowerCase()
      .includes(q)
  })
  if (!list.length) {
    return `<div class="empty-filter">
      <p>Không tìm thấy album phù hợp trên trang của ${escapeHtml(getMemberById(activeMemberId).name)}.</p>
      <a href="#post" class="action-btn">+ Đăng kỷ niệm</a>
    </div>`
  }
  return list
    .map((p, i) => {
      const isMine = isOwnedByCurrentMember(p)
      return `<div class="row-wrap" style="--i:${i}">
        <a href="#case/${escapeHtml(p.id)}" class="row">
          <span>${num(i + 1)}</span>
          <img src="${escapeHtml(sanitizeUrl(p.cover))}" alt="" loading="lazy">
          <h2>${escapeHtml(p.title)}</h2>
          <span class="role">${escapeHtml(isMine ? 'Của tôi' : `Từ ${getMemberDisplay(p.ownerId)}`)} · ${escapeHtml(p.categoryLabel || CATEGORY_MAP[p.category])}</span>
          <span>${escapeHtml(p.date ? MemoryStore.formatVietnameseDate(p.date) : p.year)}</span>
          <span class="up"></span>
        </a>
        ${
          !isMine
            ? `<button type="button" class="row-hide-btn" data-toggle-hide="${escapeHtml(p.id)}" data-hide-next="hide">Ẩn</button>`
            : ''
        }
      </div>`
    })
    .join('')
}

function indexPage() {
  const active = getMemberById(activeMemberId)
  return `<section class="archive">
    <div class="index-top">
      <h1>Kỷ niệm trên trang ${escapeHtml(active.name)}</h1>
      <a href="#work">Trang chủ ${arr}</a>
    </div>
    ${renderHiddenDrawer()}
    <div class="archive-tools">
      <div class="filter-tabs" role="group" aria-label="Lọc mục lục">
        <button type="button" data-index-filter="all" aria-pressed="${indexFilter === 'all'}">Tất cả</button>
        <button type="button" data-index-filter="mine" aria-pressed="${indexFilter === 'mine'}">Của ${escapeHtml(active.code)}</button>
        <button type="button" data-index-filter="shared" aria-pressed="${indexFilter === 'shared'}">Được chia sẻ</button>
        <button type="button" data-index-filter="solo" aria-pressed="${indexFilter === 'solo'}">Bản thân</button>
        <button type="button" data-index-filter="couple" aria-pressed="${indexFilter === 'couple'}">Cặp đôi</button>
        <button type="button" data-index-filter="family" aria-pressed="${indexFilter === 'family'}">Gia đình</button>
        <button type="button" data-index-filter="friends" aria-pressed="${indexFilter === 'friends'}">Bạn bè</button>
        <button type="button" data-index-filter="pets" aria-pressed="${indexFilter === 'pets'}">Thú cưng</button>
      </div>
      <div class="archive-search">
        <select class="sort-select" data-sort-order aria-label="Sắp xếp theo thời gian">
          <option value="newest" ${getActiveSortOrder() === 'newest' ? 'selected' : ''}>Mới → Cũ</option>
          <option value="oldest" ${getActiveSortOrder() === 'oldest' ? 'selected' : ''}>Cũ → Mới</option>
        </select>
        <input type="search" data-index-search value="${escapeHtml(indexQuery)}" placeholder="Tìm tên, người đăng, địa điểm…" aria-label="Tìm kiếm kỷ niệm" />
      </div>
    </div>
    <div data-index-rows>${renderIndexRows()}</div>
  </section>${footer}`
}

let touch
main.addEventListener(
  'touchstart',
  (e) => {
    touch = e.touches.length === 1 && e.target.closest('.slide') ? e.touches[0] : null
  },
  { passive: true },
)
main.addEventListener(
  'touchend',
  (e) => {
    if (!touch || page !== 'work') return
    const dx = touch.clientX - e.changedTouches[0].clientX
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(touch.clientY - e.changedTouches[0].clientY)) {
      if (e.cancelable) e.preventDefault()
      select(current + Math.sign(dx), Math.sign(dx))
    }
    touch = null
  },
  { passive: false },
)

// Inline swipeable carousel controls for collection cards
function syncPrintCarouselUI(carousel, forcedIndex) {
  const track = carousel.querySelector('[data-print-track]')
  if (!track) return
  const total = Math.max(1, Number(carousel.dataset.total) || track.children.length || 1)
  const w = track.clientWidth || 1
  const idx =
    forcedIndex !== undefined
      ? forcedIndex
      : Math.max(0, Math.min(total - 1, Math.round(track.scrollLeft / w)))
  const countEl = carousel.querySelector('[data-print-count]')
  if (countEl) countEl.textContent = `${idx + 1} / ${total}`
  const dots = carousel.querySelectorAll('[data-print-dots] span')
  dots.forEach((dot, i) => dot.classList.toggle('is-active', i === idx))
}

let printDrag = null
let printSuppressClick = false

main.addEventListener(
  'scroll',
  (e) => {
    const track = e.target
    if (!track || !track.matches || !track.matches('[data-print-track]')) return
    const carousel = track.closest('[data-print-carousel]')
    if (carousel) syncPrintCarouselUI(carousel)
  },
  { capture: true, passive: true },
)

main.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button !== 0) return
  const track = e.target.closest('[data-print-track]')
  if (!track) return
  const carousel = track.closest('[data-print-carousel]')
  if (!carousel || Number(carousel.dataset.total) <= 1) return
  printSuppressClick = false
  printDrag = {
    track,
    carousel,
    startX: e.clientX,
    startScroll: track.scrollLeft,
    moved: false,
  }
})

window.addEventListener('pointermove', (e) => {
  if (!printDrag) return
  const dx = e.clientX - printDrag.startX
  if (!printDrag.moved && Math.abs(dx) > 6) {
    printDrag.moved = true
    printDrag.track.classList.add('is-dragging')
  }
  if (printDrag.moved) {
    printDrag.track.scrollLeft = printDrag.startScroll - dx
  }
})

function endPrintDrag() {
  if (!printDrag) return
  const { track, carousel, moved, startScroll } = printDrag
  printDrag = null
  track.classList.remove('is-dragging')
  if (!moved) return
  printSuppressClick = true
  setTimeout(() => {
    printSuppressClick = false
  }, 60)
  const w = track.clientWidth || 1
  const delta = track.scrollLeft - startScroll
  let targetIdx = Math.round(startScroll / w)
  if (delta > w * 0.14) targetIdx += 1
  else if (delta < -w * 0.14) targetIdx -= 1
  else targetIdx = Math.round(track.scrollLeft / w)
  const total = Math.max(1, Number(carousel.dataset.total) || track.children.length || 1)
  targetIdx = Math.max(0, Math.min(total - 1, targetIdx))
  track.scrollTo({ left: targetIdx * w, behavior: 'smooth' })
  syncPrintCarouselUI(carousel, targetIdx)
}
window.addEventListener('pointerup', endPrintDrag)
window.addEventListener('pointercancel', endPrintDrag)

main.addEventListener(
  'click',
  (e) => {
    const stepBtn = e.target.closest('[data-print-step]')
    if (stepBtn) {
      e.preventDefault()
      e.stopPropagation()
      const carousel = stepBtn.closest('[data-print-carousel]')
      const track = carousel?.querySelector('[data-print-track]')
      if (!carousel || !track) return
      const total = Math.max(1, Number(carousel.dataset.total) || track.children.length || 1)
      if (total <= 1) return
      const w = track.clientWidth || 1
      const cur = Math.max(0, Math.min(total - 1, Math.round(track.scrollLeft / w)))
      const step = Number(stepBtn.dataset.printStep) || 1
      const next = (cur + step + total) % total
      track.scrollTo({ left: next * w, behavior: 'smooth' })
      syncPrintCarouselUI(carousel, next)
      return
    }
    if (printSuppressClick && e.target.closest('.print-slide')) {
      e.preventDefault()
      e.stopPropagation()
      printSuppressClick = false
    }
  },
  true,
)

let caseFabHoverTimer = 0
let caseFabPointerInside = false
let caseFabInitialized = false
let caseFabSuppressNextClick = false
const CASE_FAB_CLOSE_DELAY_MS = 2000

function scheduleCaseFabClose(delayMs = CASE_FAB_CLOSE_DELAY_MS) {
  if (caseFabHoverTimer) clearTimeout(caseFabHoverTimer)
  caseFabHoverTimer = setTimeout(() => {
    caseFabHoverTimer = 0
    if (caseFabPointerInside) return
    setCaseFabOpen(false)
  }, delayMs)
}

function setCaseFabOpen(open) {
  if (!caseFabEl) return
  if (caseFabHoverTimer) {
    clearTimeout(caseFabHoverTimer)
    caseFabHoverTimer = 0
  }
  const willOpen = Boolean(open)
  caseFabEl.classList.toggle('is-open', willOpen)
  caseFabEl.classList.toggle('is-peek', willOpen)
  if (!willOpen) {
    caseFabEl.querySelectorAll('.is-label-shown').forEach((el) => el.classList.remove('is-label-shown'))
  }
  const toggleBtn = caseFabEl.querySelector('[data-fab-toggle]')
  if (toggleBtn) {
    toggleBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false')
    toggleBtn.setAttribute('aria-label', 'Mở nhanh 4 nút điều hướng')
  }
  const itemsWrap = caseFabEl.querySelector('[data-fab-items]')
  if (itemsWrap) {
    itemsWrap.setAttribute('aria-hidden', willOpen ? 'false' : 'true')
    itemsWrap.inert = !willOpen
  }
}

function ensureCaseFabDock() {
  if (!caseFabEl || caseFabInitialized) return
  const topSvg =
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m6 11 6-6 6 6"/></svg>'
  const bottomSvg =
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="m6 13 6 6 6-6"/></svg>'
  const backSvg =
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="m11 6-6 6 6 6"/></svg>'
  const nextSvg =
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>'

  // Order top-to-bottom: Lên đầu trang -> Xuống cuối -> Quay lại -> Kế tiếp
  const items = [
    `<button type="button" class="case-fab-item" data-fab-action="top" aria-label="Lên đầu trang" style="--fab-i:3"><span class="case-fab-item-label">Lên đầu trang</span><span class="case-fab-item-icon">${topSvg}</span></button>`,
    `<button type="button" class="case-fab-item" data-fab-action="bottom" aria-label="Xuống cuối trang" style="--fab-i:2"><span class="case-fab-item-label">Xuống cuối</span><span class="case-fab-item-icon">${bottomSvg}</span></button>`,
    `<a href="#work" class="case-fab-item" data-fab-action="back" aria-label="Quay lại trang chủ" style="--fab-i:1"><span class="case-fab-item-label">Quay lại</span><span class="case-fab-item-icon">${backSvg}</span></a>`,
    `<a href="#index" class="case-fab-item" data-fab-action="next" aria-label="Kỷ niệm kế tiếp" style="--fab-i:0"><span class="case-fab-item-label">Kế tiếp</span><span class="case-fab-item-icon">${nextSvg}</span></a>`,
  ]

  caseFabEl.innerHTML = `<div class="case-fab-items" data-fab-items aria-hidden="true" inert>${items.join('')}</div><button type="button" class="case-fab-toggle" data-fab-toggle aria-expanded="false" aria-label="Mở nhanh 4 nút điều hướng" title="Điều hướng nhanh"><span class="fab-grid-icon" aria-hidden="true"><i></i><i></i><i></i><i></i></span></button>`
  caseFabInitialized = true
}

function updateCaseFabDock(album) {
  if (!caseFabEl) return
  ensureCaseFabDock()
  const topBtn = caseFabEl.querySelector('[data-fab-action="top"]')
  const bottomBtn = caseFabEl.querySelector('[data-fab-action="bottom"]')
  const backBtn = caseFabEl.querySelector('[data-fab-action="back"]')
  const nextBtn = caseFabEl.querySelector('[data-fab-action="next"]')
  const toggleBtn = caseFabEl.querySelector('[data-fab-toggle]')

  const navPool = projects.length ? projects : album ? [album] : []
  const isCaseView = page === 'case' && Boolean(album) && navPool.length > 1

  if (isCaseView) {
    const curIdx = Math.max(
      0,
      navPool.findIndex((item) => item.id === album.id),
    )
    const prevAlbum = navPool[(curIdx - 1 + navPool.length) % navPool.length]
    const nextAlbum = navPool[(curIdx + 1) % navPool.length]

    caseFabEl.style.setProperty('--fab-max', '3')
    if (topBtn) topBtn.style.setProperty('--fab-i', '3')
    if (bottomBtn) bottomBtn.style.setProperty('--fab-i', '2')
    if (backBtn) {
      backBtn.style.setProperty('--fab-i', '1')
      backBtn.setAttribute('href', `#case/${prevAlbum.id}`)
      backBtn.setAttribute('aria-label', `Quay lại kỷ niệm trước: ${prevAlbum.title}`)
      backBtn.hidden = false
      const labelEl = backBtn.querySelector('.case-fab-item-label')
      if (labelEl) labelEl.textContent = 'Quay lại'
    }
    if (nextBtn) {
      nextBtn.style.setProperty('--fab-i', '0')
      nextBtn.setAttribute('href', `#case/${nextAlbum.id}`)
      nextBtn.setAttribute('aria-label', `Kỷ niệm kế tiếp: ${nextAlbum.title}`)
      nextBtn.hidden = false
      const labelEl = nextBtn.querySelector('.case-fab-item-label')
      if (labelEl) labelEl.textContent = 'Kế tiếp'
    }
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-label', 'Mở nhanh 4 nút điều hướng')
    }
  } else {
    caseFabEl.style.setProperty('--fab-max', '1')
    if (topBtn) topBtn.style.setProperty('--fab-i', '1')
    if (bottomBtn) bottomBtn.style.setProperty('--fab-i', '0')
    if (backBtn) backBtn.hidden = true
    if (nextBtn) nextBtn.hidden = true
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-label', 'Mở nhanh nút lên đầu và xuống cuối')
    }
  }

  caseFabEl.hidden = false
}

if (caseFabEl) {
  caseFabEl.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return
    caseFabPointerInside = true
    setCaseFabOpen(true)
  })
  caseFabEl.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse') return
    caseFabPointerInside = false
    scheduleCaseFabClose(CASE_FAB_CLOSE_DELAY_MS)
  })
  caseFabEl.addEventListener('pointerover', (e) => {
    const item = e.target.closest('.case-fab-item')
    if (!item) return
    caseFabEl.querySelectorAll('.is-label-shown').forEach((el) => {
      if (el !== item) el.classList.remove('is-label-shown')
    })
    item.classList.add('is-label-shown')
  })
  caseFabEl.addEventListener('pointerout', (e) => {
    const item = e.target.closest('.case-fab-item')
    if (!item) return
    if (e.relatedTarget && item.contains(e.relatedTarget)) return
    item.classList.remove('is-label-shown')
  })
  caseFabEl.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') {
      const wasClosed = !caseFabEl.classList.contains('is-open')
      caseFabPointerInside = false
      if (wasClosed) {
        caseFabSuppressNextClick = true
        setCaseFabOpen(true)
        scheduleCaseFabClose(CASE_FAB_CLOSE_DELAY_MS)
        return
      }
      scheduleCaseFabClose(CASE_FAB_CLOSE_DELAY_MS)
    } else {
      caseFabPointerInside = true
      if (caseFabHoverTimer) {
        clearTimeout(caseFabHoverTimer)
        caseFabHoverTimer = 0
      }
    }
    const item = e.target.closest('.case-fab-item')
    if (!item || e.pointerType === 'mouse') return
    caseFabEl.querySelectorAll('.is-label-shown').forEach((el) => {
      if (el !== item) el.classList.remove('is-label-shown')
    })
    item.classList.add('is-label-shown')
  })
  caseFabEl.addEventListener('click', (e) => {
    if (caseFabSuppressNextClick) {
      e.preventDefault()
      caseFabSuppressNextClick = false
      return
    }
    const toggle = e.target.closest('[data-fab-toggle]')
    if (toggle) {
      e.preventDefault()
      if (!caseFabEl.classList.contains('is-open')) {
        setCaseFabOpen(true)
      }
      if (!caseFabPointerInside) {
        scheduleCaseFabClose(CASE_FAB_CLOSE_DELAY_MS)
      }
      return
    }
    const actionEl = e.target.closest('[data-fab-action]')
    if (!actionEl) return
    const action = actionEl.dataset.fabAction
    if (action === 'top') {
      e.preventDefault()
      smoothScrollToY(0)
    } else if (action === 'bottom') {
      e.preventDefault()
      smoothScrollToY(document.documentElement.scrollHeight)
    }
    if (!caseFabPointerInside) {
      scheduleCaseFabClose(CASE_FAB_CLOSE_DELAY_MS)
    }
  })
  document.addEventListener('pointerdown', (e) => {
    if (!caseFabEl.classList.contains('is-open')) return
    if (!e.target.closest('[data-case-fab]')) {
      caseFabPointerInside = false
      scheduleCaseFabClose(400)
    }
  })
}

const entrances = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) continue
    entrances.unobserve(target)
    if (reduced.matches) continue
    target.animate(
      target.matches('figure,.print')
        ? [{ clipPath: 'inset(0 0 18% 0)' }, { clipPath: 'inset(0)' }]
        : [
            { opacity: 0.3, transform: 'translateY(32px)' },
            { opacity: 1, transform: 'none' },
          ],
      { duration: 640, easing: 'cubic-bezier(.18,.78,.16,1)' },
    )
  }
})

function showPhoto(i) {
  if (!photos.length) return
  position = (i + photos.length) % photos.length
  const source = photos[position]
  const srcImg = source.querySelector('img')
  const image = viewer.querySelector('img')
  image.src = srcImg.src
  image.alt = srcImg.alt
  viewer.querySelector('[role=status]').textContent = source.dataset.photoName || ''
  viewer.querySelector('.zoom-count').textContent = `${num(position + 1)} / ${num(photos.length)}`
  if (!viewer.open) viewer.showModal()
  else if (!reduced.matches) image.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 240 })
}

function getTikTokView() {
  return context.getFeature('tiktok-view') || null
}

function resolveTikTokAlbumPool() {
  const isGuest = Boolean(context.state?.guestView?.enabled)
  if (isGuest && context.state?.guestView?.album) {
    return [context.state.guestView.album]
  }
  if (ownerPreviewAlbum) {
    return [ownerPreviewAlbum]
  }
  if (Array.isArray(projects) && projects.length) {
    return projects
  }
  return Array.isArray(allAlbums) ? allAlbums : []
}

function resolveTikTokIndices(pool, clickedPhotoIndex = 0) {
  let albumIdx = 0
  if (page === 'case') {
    const routeId = (location.hash.slice(1) || '').replace(/^case\//, '')
    const found = pool.findIndex((a) => a?.id === routeId)
    if (found >= 0) albumIdx = found
  } else if (pool.length) {
    albumIdx = Math.max(0, Math.min(pool.length - 1, Number(current) || 0))
  }

  let photoIdx = Math.max(0, Number(clickedPhotoIndex) || 0)
  const targetAlbum = pool[albumIdx]
  const srcEl = photos[photoIdx]?.querySelector('img')
  const clickedSrc = srcEl?.getAttribute('src') || srcEl?.src || ''
  if (targetAlbum && clickedSrc) {
    const rawGallery = Array.isArray(targetAlbum.gallery) ? targetAlbum.gallery : []
    const seen = new Set()
    const slideSrcs = []
    for (const ph of rawGallery) {
      const s = String(ph?.src || '').trim()
      if (s && !seen.has(s)) {
        seen.add(s)
        slideSrcs.push(s)
      }
    }
    const coverSrc = String(targetAlbum.cover || '').trim()
    if (coverSrc && !seen.has(coverSrc)) slideSrcs.unshift(coverSrc)
    const matchIdx = slideSrcs.findIndex((s) => s === clickedSrc || clickedSrc.endsWith(s.replace(/^\.\//, '/')))
    if (matchIdx >= 0) photoIdx = matchIdx
  }

  return { albumIdx, photoIdx }
}

function openTikTokViewer(clickedPhotoIndex = 0, { force = false, albumId = '' } = {}) {
  const tiktokView = getTikTokView()
  if (!tiktokView || typeof tiktokView.open !== 'function') return false
  if (!force && tiktokView.getPreferredMode?.() !== 'tiktok') return false

  const pool = resolveTikTokAlbumPool()
  if (!pool.length) return false

  const resolved = resolveTikTokIndices(pool, clickedPhotoIndex)
  let albumIdx = resolved.albumIdx
  let photoIdx = resolved.photoIdx
  if (albumId) {
    const matchedIdx = pool.findIndex((a) => a?.id === albumId)
    if (matchedIdx >= 0) {
      albumIdx = matchedIdx
      photoIdx = 0
    }
  }
  const targetAlbum = pool[albumIdx]
  const isGuestLockedView = Boolean(context.state?.guestView?.enabled || ownerPreviewAlbum)
  if (isGuestLockedView && isAlbumSealed(targetAlbum)) return false
  if (viewer.open) viewer.close()

  return tiktokView.open({
    albums: pool,
    albumIndex: albumIdx,
    photoIndex: photoIdx,
    notes: guestbookNotes,
    onSwitchToClassic: ({ photoIndex: nextPhotoIdx }) => {
      if (photos.length) {
        showPhoto(Math.max(0, Math.min(photos.length - 1, Number(nextPhotoIdx) || 0)))
      }
    },
  })
}

function moveTo(target) {
  target?.scrollIntoView({ behavior: reduced.matches ? 'instant' : 'smooth' })
}

function updateChapters() {
  if (!chapters.length) return
  const active = Math.max(
    0,
    chapters.findLastIndex((el) => el.getBoundingClientRect().top <= innerHeight * 0.34),
  )
  main
    .querySelectorAll('[data-chapter]')
    .forEach((btn, i) => btn.setAttribute('aria-pressed', i === active))
}

window.addEventListener(
  'scroll',
  () => {
    if (saving || lastHash !== location.hash || document.documentElement.classList.contains('has-active-splash')) return
    saving = requestAnimationFrame(() => {
      saving = 0
      if (lastHash !== location.hash || document.documentElement.classList.contains('has-active-splash')) return
      updateChapters()
      if (history.state?.y !== scrollY && performance.now() - lastSaved > 500) {
        lastSaved = performance.now()
        history.replaceState({ ...history.state, y: scrollY }, '')
      }
    })
  },
  { passive: true },
)

function getActivePrefs() {
  return getMemberAppearance(activeMemberId, memberPrefsMap)
}

function getCurrentColorAlbum() {
  if (page !== 'case') return null
  const caseId = location.hash.startsWith('#case/') ? location.hash.slice(6) : null
  if (!caseId) return null
  const found = allAlbums.find((p) => p.id === caseId)
  return found && (sampleMode || MemoryStore.canMemberAccessAlbum(found, activeMemberId, memberLinks))
    ? found
    : null
}

function saveMemberPrefPatch(patch) {
  if (sampleMode) return Promise.resolve()
  const prev = memberPrefsMap[activeMemberId] || {}
  memberPrefsMap = { ...memberPrefsMap, [activeMemberId]: { ...prev, ...patch } }
  return MemoryStore.setMemberPrefs(activeMemberId, patch).catch((err) => {
    console.error('Lỗi lưu thiết lập giao diện:', err)
  })
}

let audioAutoplayBlocked = false
let guestParticleOverride = null
let draggingPhotoIdx = null
let pendingGuestDraftPublish = false
let guestDraftSnapshot = null
let guestDraftReturnScroll = 0
let savedAudioRecBeforeDraft = null
let savedAudioPlayingBeforeDraft = false
let sampleAlbumAudioActive = false
let savedAudioRecBeforeSample = null
let savedAudioPlayingBeforeSample = false
let activeSampleAlbumId = ''
let capsuleTimerId = 0

function getAlbumUnlockMs(album) {
  const raw = album?.unlockAt ?? album?.audioMedia?.unlockAt ?? ''
  if (!raw) return 0
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0
  const ms = Date.parse(String(raw).trim())
  return Number.isFinite(ms) ? ms : 0
}

function isAlbumSealed(album, nowMs = Date.now()) {
  const unlockMs = getAlbumUnlockMs(album)
  return unlockMs > 0 && unlockMs > nowMs
}

function formatUnlockDateTime(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const d = new Date(ms)
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function clearCapsuleTimer() {
  if (capsuleTimerId) {
    clearInterval(capsuleTimerId)
    capsuleTimerId = 0
  }
}

function syncSampleAlbumAtmosphere(activeAlbum) {
  if (document.body?.dataset?.guestView === '1' || ownerPreviewAlbum?.__isGuestDraftPreview) return
  if (sampleMode && activeAlbum && activeAlbum.id) {
    const nextParticle = String(activeAlbum.particleType || '').trim().toLowerCase()
    guestParticleOverride = ['off', 'petals', 'snow', 'leaves', 'dust', 'fireflies'].includes(nextParticle)
      ? nextParticle
      : 'off'
    const nextAudioUrl = String(activeAlbum.audioMedia?.url || '').trim()
    if (activeSampleAlbumId !== activeAlbum.id) {
      if (!sampleAlbumAudioActive) {
        savedAudioRecBeforeSample = activeAudioRec
        savedAudioPlayingBeforeSample = isAudioPlaying
      }
      activeSampleAlbumId = activeAlbum.id
      if (nextAudioUrl && isPresetAudioUrl(nextAudioUrl)) {
        sampleAlbumAudioActive = true
        activeAudioRec = {
          url: nextAudioUrl,
          name: String(activeAlbum.audioMedia?.name || 'Nhạc nền').trim(),
          mimeType: 'audio/preset',
        }
        syncAudioElement(true)
      } else if (sampleAlbumAudioActive) {
        stopPresetTrack()
        activeAudioRec = null
        isAudioPlaying = false
        updateAudioQuickBtn()
      }
    }
    syncAmbientParticles()
    return
  }

  if (activeSampleAlbumId || sampleAlbumAudioActive) {
    activeSampleAlbumId = ''
    guestParticleOverride = null
    if (sampleAlbumAudioActive) {
      sampleAlbumAudioActive = false
      stopPresetTrack()
      activeAudioRec = savedAudioRecBeforeSample
      const shouldResume = savedAudioPlayingBeforeSample
      savedAudioRecBeforeSample = null
      savedAudioPlayingBeforeSample = false
      if (activeAudioRec) {
        syncAudioElement(shouldResume)
      } else {
        isAudioPlaying = false
        updateAudioQuickBtn()
      }
    }
    syncAmbientParticles()
  }
}

function updateAudioQuickBtn() {
  const hasAudio = Boolean(
    activeAudioRec && (activeAudioRec.blob || activeAudioRec.dataUrl || activeAudioRec.url),
  )
  const quickBtn = document.querySelector('header [data-audio-toggle]')
  const quickIcon = document.querySelector('[data-audio-quick-icon]')
  if (quickBtn) {
    quickBtn.hidden = !hasAudio
    quickBtn.classList.toggle('is-playing', isAudioPlaying)
    quickBtn.classList.toggle('is-autoplay-blocked', audioAutoplayBlocked && !isAudioPlaying)
    quickBtn.setAttribute(
      'aria-label',
      isAudioPlaying
        ? 'Tạm dừng nhạc nền'
        : audioAutoplayBlocked
          ? 'Chạm để bật nhạc nền'
          : 'Phát nhạc nền',
    )
    quickBtn.title = isAudioPlaying
      ? activeAudioRec?.name || 'Đang phát nhạc nền'
      : audioAutoplayBlocked
        ? 'Chạm để bật nhạc nền'
        : activeAudioRec?.name || 'Nhạc nền'
  }
  if (quickIcon) {
    quickIcon.textContent = isAudioPlaying ? '❚❚' : '♪'
  }
  const stateEl = topMenuDrawer?.querySelector('[data-menu-audio-state]')
  if (stateEl) {
    stateEl.textContent = isAudioPlaying
      ? 'Đang phát'
      : audioAutoplayBlocked
        ? 'Chạm để bật'
        : hasAudio
          ? 'Đã tạm dừng'
          : 'Chưa có nhạc'
  }
  const drawerToggle = topMenuDrawer?.querySelector('[data-audio-toggle]')
  if (drawerToggle) {
    drawerToggle.textContent = isAudioPlaying ? 'Tạm dừng' : 'Phát nhạc'
  }
}

function syncAudioElement(autoplay = false) {
  const prefs = getActivePrefs()
  const targetVol = Math.max(0, Math.min(1, Number(prefs.audioVolume ?? 0.6)))
  audioAutoplayBlocked = false
  const recUrl = String(activeAudioRec?.url || '').trim()

  if (recUrl && isPresetAudioUrl(recUrl)) {
    if (bgAudioEl) {
      bgAudioEl.pause()
      bgAudioEl.removeAttribute('src')
    }
    if (activeAudioUrl) {
      URL.revokeObjectURL(activeAudioUrl)
      activeAudioUrl = ''
    }
    setPresetTrackVolume(targetVol)
    if (autoplay) {
      Promise.resolve(playPresetTrack(recUrl, { volume: targetVol }))
        .then((ok) => {
          audioAutoplayBlocked = !ok
          isAudioPlaying = Boolean(ok)
          updateAudioQuickBtn()
        })
        .catch(() => {
          audioAutoplayBlocked = true
          isAudioPlaying = false
          updateAudioQuickBtn()
        })
    } else {
      isAudioPlaying = Boolean(getActivePresetTrackId())
      updateAudioQuickBtn()
    }
    return
  }

  stopPresetTrack()
  if (!bgAudioEl) return
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl)
    activeAudioUrl = ''
  }
  bgAudioEl.volume = targetVol
  bgAudioEl.loop = prefs.audioLoop !== false

  if (activeAudioRec?.blob instanceof Blob) {
    activeAudioUrl = URL.createObjectURL(activeAudioRec.blob)
    bgAudioEl.src = activeAudioUrl
  } else if (activeAudioRec?.dataUrl && sanitizeUrl(activeAudioRec.dataUrl)) {
    bgAudioEl.src = sanitizeUrl(activeAudioRec.dataUrl)
  } else if (recUrl && /^(https:\/\/|\.\/)/i.test(recUrl)) {
    bgAudioEl.src = recUrl
  } else {
    bgAudioEl.pause()
    bgAudioEl.removeAttribute('src')
    bgAudioEl.load()
    isAudioPlaying = false
    updateAudioQuickBtn()
    return
  }

  if (autoplay) {
    bgAudioEl
      .play()
      .then(() => {
        audioAutoplayBlocked = false
        isAudioPlaying = true
        updateAudioQuickBtn()
      })
      .catch(() => {
        audioAutoplayBlocked = true
        isAudioPlaying = false
        updateAudioQuickBtn()
      })
  } else {
    isAudioPlaying = !bgAudioEl.paused
    updateAudioQuickBtn()
  }
}

if (bgAudioEl) {
  bgAudioEl.addEventListener('play', () => {
    isAudioPlaying = true
    updateAudioQuickBtn()
  })
  bgAudioEl.addEventListener('pause', () => {
    isAudioPlaying = false
    updateAudioQuickBtn()
  })
  bgAudioEl.addEventListener('ended', () => {
    if (!bgAudioEl.loop) {
      isAudioPlaying = false
      updateAudioQuickBtn()
    }
  })
}

async function loadMemberMedia(memberId) {
  const [bg, audio] = await Promise.all([
    MemoryStore.getMemberBg(memberId),
    MemoryStore.getMemberAudio(memberId),
  ])
  if (memberId !== activeMemberId) return
  activeBgDataUrl = bg || null
  activeAudioRec = audio || null
  syncAudioElement(false)
}

function syncMilestoneHeight() {
  if (!milestoneBarEl || milestoneBarEl.hidden) {
    document.documentElement.style.removeProperty('--milestone-h')
    return
  }
  const h = Math.ceil(milestoneBarEl.getBoundingClientRect().height)
  if (h > 0) document.documentElement.style.setProperty('--milestone-h', `${h}px`)
}

function renderMilestoneBar() {
  if (!milestoneBarEl) return
  const prefs = getActivePrefs()
  const activeTimers = prefs.timers
    .filter((t) => t && t.enabled !== false)
    .slice(0, MAX_VISIBLE_TIMERS)
  const timerStyle = prefs.timerStyle || 'flip'
  if (!activeTimers.length) {
    milestoneBarEl.hidden = true
    milestoneBarEl.innerHTML = ''
    document.documentElement.classList.remove('has-milestone-bar')
    syncMilestoneHeight()
    return
  }
  const nowMs = Date.now()
  milestoneBarEl.innerHTML = activeTimers
    .map((t) => {
      const info = getTimerParts(t, nowMs)
      return `<button type="button" class="milestone-chip${info.reached ? ' is-reached' : ''}" data-open-timers title="Nhấn để chỉnh sửa đồng hồ hoặc đổi kiểu hiển thị">
        <span class="milestone-chip-info">
          <span class="milestone-chip-label">${escapeHtml(t.label)}</span>
          <span class="milestone-chip-sub" data-bar-sub="${escapeHtml(t.id)}">${escapeHtml(info.sub)}</span>
        </span>
        ${renderClockUnits(t.id, info, timerStyle, 'bar')}
      </button>`
    })
    .join('')
  milestoneBarEl.hidden = false
  document.documentElement.classList.add('has-milestone-bar')
  syncMilestoneHeight()
}

window.addEventListener('resize', () => {
  if (milestoneBarEl && !milestoneBarEl.hidden) syncMilestoneHeight()
})

function setFlipHalfText(digitEl, selector, text) {
  const span = digitEl.querySelector(`${selector} > span`)
  if (span) span.textContent = text
}

function createFlipDigitHtml(ch) {
  const safeCh = escapeHtml(ch)
  return `<span class="flip-digit" data-val="${safeCh}">
    <span class="flip-base flip-base-top" aria-hidden="true"><span>${safeCh}</span></span>
    <span class="flip-base flip-base-bottom" aria-hidden="true"><span>${safeCh}</span></span>
    <span class="flip-leaf flip-leaf-top" aria-hidden="true"><span>${safeCh}</span></span>
    <span class="flip-leaf flip-leaf-bottom" aria-hidden="true"><span>${safeCh}</span></span>
  </span>`
}

function animateFlipDigit(digitEl, nextCh, shouldAnimate) {
  const prevCh = digitEl.dataset.val ?? ''
  if (prevCh === nextCh) return
  digitEl.dataset.val = nextCh

  if (digitEl._flipTimer) {
    clearTimeout(digitEl._flipTimer)
    digitEl._flipTimer = 0
  }

  if (!shouldAnimate || reduced.matches || !prevCh) {
    digitEl.classList.remove('is-flipping')
    setFlipHalfText(digitEl, '.flip-base-top', nextCh)
    setFlipHalfText(digitEl, '.flip-base-bottom', nextCh)
    setFlipHalfText(digitEl, '.flip-leaf-top', nextCh)
    setFlipHalfText(digitEl, '.flip-leaf-bottom', nextCh)
    return
  }

  setFlipHalfText(digitEl, '.flip-base-top', nextCh)
  setFlipHalfText(digitEl, '.flip-base-bottom', prevCh)
  setFlipHalfText(digitEl, '.flip-leaf-top', prevCh)
  setFlipHalfText(digitEl, '.flip-leaf-bottom', nextCh)

  digitEl.classList.remove('is-flipping')
  void digitEl.offsetWidth
  digitEl.classList.add('is-flipping')

  digitEl._flipTimer = setTimeout(() => {
    digitEl._flipTimer = 0
    const settled = digitEl.dataset.val ?? nextCh
    setFlipHalfText(digitEl, '.flip-base-bottom', settled)
    setFlipHalfText(digitEl, '.flip-leaf-top', settled)
    digitEl.classList.remove('is-flipping')
  }, 540)
}

function updateClockUnitEl(el, nextText, isFlip) {
  if (!el) return
  if (el.classList.contains('flip-card')) {
    const prevText = el.dataset.val ?? ''
    if (prevText === nextText) return
    el.dataset.val = nextText
    const chars = String(nextText).split('')
    let digits = [...el.querySelectorAll('.flip-digit')]
    if (digits.length !== chars.length) {
      el.innerHTML = chars.map(createFlipDigitHtml).join('')
      return
    }
    chars.forEach((ch, idx) => {
      animateFlipDigit(digits[idx], ch, isFlip)
    })
    return
  }

  if (el.textContent === nextText) return
  el.textContent = nextText
}

function tickAllTimers() {
  const prefs = getActivePrefs()
  if (!prefs.timers.length) return
  const nowMs = Date.now()
  const isFlip = (prefs.timerStyle || 'flip') === 'flip'
  const keys = ['d', 'h', 'm', 's']
  for (const t of prefs.timers) {
    const info = getTimerParts(t, nowMs)
    const barSub = milestoneBarEl?.querySelector(`[data-bar-sub="${t.id}"]`)
    if (barSub) {
      barSub.textContent = info.sub
      barSub.closest('.milestone-chip')?.classList.toggle('is-reached', info.reached)
    }
    for (const k of keys) {
      const barUnit = milestoneBarEl?.querySelector(`[data-bar-unit="${t.id}:${k}"]`)
      if (barUnit) updateClockUnitEl(barUnit, info[k], isFlip)
      if (isTopMenuOpen && topMenuDrawer) {
        const menuUnit = topMenuDrawer.querySelector(`[data-menu-unit="${t.id}:${k}"]`)
        if (menuUnit) updateClockUnitEl(menuUnit, info[k], isFlip)
      }
    }
    if (isTopMenuOpen && topMenuDrawer) {
      const menuSub = topMenuDrawer.querySelector(`[data-timer-sub="${t.id}"]`)
      if (menuSub) menuSub.textContent = info.sub
    }
  }
}

function startTimerTicker() {
  if (timerTickHandle) return
  timerTickHandle = setInterval(tickAllTimers, 1000)
}
startTimerTicker()
window.addEventListener('pagehide', () => {
  if (timerTickHandle) clearInterval(timerTickHandle)
  timerTickHandle = 0
})

function syncTopMenuUI() {
  if (!topMenuDrawer) return
  if (isTopMenuOpen) {
    const prevBody = topMenuDrawer.querySelector('.top-menu-body')
    const savedScrollTop = prevBody ? prevBody.scrollTop : 0
    topMenuDrawer.innerHTML = renderTopMenuDrawerContent()
    const nextBody = topMenuDrawer.querySelector('.top-menu-body')
    if (nextBody && savedScrollTop > 0) {
      nextBody.scrollTop = savedScrollTop
      requestAnimationFrame(() => {
        if (nextBody.isConnected) nextBody.scrollTop = savedScrollTop
      })
    }
  }
  const btn = document.querySelector('[data-toggle-top-menu]')
  if (btn) {
    btn.setAttribute('aria-expanded', String(isTopMenuOpen))
    btn.setAttribute('aria-label', isTopMenuOpen ? 'Đóng menu' : 'Mở menu')
  }
  updateAudioQuickBtn()
  renderMilestoneBar()
}

let topMenuCloseTimer = 0

function openTopMenu(scrollTargetSelector) {
  isTopMenuOpen = true
  document.body.classList.add('is-top-menu-open')
  if (scrollTargetSelector && scrollTargetSelector.includes('Đồng hồ')) {
    openMenuSections.add('appearanceGroup')
    openMenuSections.add('timers')
  }
  if (topMenuCloseTimer) {
    clearTimeout(topMenuCloseTimer)
    topMenuCloseTimer = 0
  }
  if (topMenuDrawer) {
    topMenuDrawer.innerHTML = renderTopMenuDrawerContent()
    topMenuDrawer.hidden = false
  }
  if (topMenuBackdrop) topMenuBackdrop.hidden = false
  document.querySelectorAll('[data-toggle-top-menu], [data-open-profile-menu]').forEach((btn) => {
    btn.setAttribute('aria-expanded', 'true')
    btn.setAttribute('aria-label', btn.hasAttribute('data-open-profile-menu') ? 'Đóng menu cá nhân' : 'Đóng menu')
  })
  syncPrimaryNavCurrent()
  requestAnimationFrame(() => {
    if (!isTopMenuOpen) return
    topMenuDrawer?.classList.add('is-open')
    topMenuBackdrop?.classList.add('is-open')
  })
  if (scrollTargetSelector) {
    requestAnimationFrame(() => {
      topMenuDrawer?.querySelector(scrollTargetSelector)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    })
  } else {
    topMenuDrawer?.querySelector('[data-close-top-menu]')?.focus({ preventScroll: true })
  }
}

function closeTopMenu() {
  isTopMenuOpen = false
  document.body.classList.remove('is-top-menu-open')
  editingTimerId = null
  timerNotice = ''
  topMenuDrawer?.classList.remove('is-open')
  topMenuBackdrop?.classList.remove('is-open')
  document.querySelectorAll('[data-toggle-top-menu], [data-open-profile-menu]').forEach((btn) => {
    btn.setAttribute('aria-expanded', 'false')
    btn.setAttribute('aria-label', btn.hasAttribute('data-open-profile-menu') ? 'Mở menu cá nhân và cài đặt' : 'Mở menu')
  })
  syncPrimaryNavCurrent()
  if (topMenuCloseTimer) clearTimeout(topMenuCloseTimer)
  topMenuCloseTimer = setTimeout(() => {
    topMenuCloseTimer = 0
    if (isTopMenuOpen) return
    if (topMenuDrawer) topMenuDrawer.hidden = true
    if (topMenuBackdrop) topMenuBackdrop.hidden = true
  }, 340)
}

function suggestPaletteForBackground(src, overlayAlpha = 0.48) {
  return new Promise((resolve) => {
    const fallback = { color: '#ffffff', surface: '#141210' }
    if (!src) {
      resolve(fallback)
      return
    }
    const img = new Image()
    img.crossOrigin = 'anonymous'
    const timer = setTimeout(() => resolve(fallback), 2500)
    img.onload = () => {
      clearTimeout(timer)
      try {
        const size = 24
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) {
          resolve(fallback)
          return
        }
        ctx.drawImage(img, 0, 0, size, size)
        const data = ctx.getImageData(0, 0, size, size).data
        let rSum = 0
        let gSum = 0
        let bSum = 0
        let count = 0
        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3] / 255
          if (a < 0.1) continue
          rSum += data[i]
          gSum += data[i + 1]
          bSum += data[i + 2]
          count++
        }
        if (!count) {
          resolve(fallback)
          return
        }
        const avgR = rSum / count
        const avgG = gSum / count
        const avgB = bSum / count
        const alpha = Math.max(0, Math.min(0.88, Number(overlayAlpha ?? 0.48)))
        // Effective RGB after the dark overlay scrim
        const effR = avgR * (1 - alpha)
        const effG = avgG * (1 - alpha)
        const effB = avgB * (1 - alpha)
        const effLum = (0.2126 * effR + 0.7152 * effG + 0.0722 * effB) / 255
        const warmth = avgR - avgB

        if (effLum >= 0.56) {
          // Bright background -> crisp dark ink & soft harmonized paper surface
          if (warmth > 18) resolve({ color: '#1b140f', surface: '#faf3e6' })
          else if (warmth < -18) resolve({ color: '#101824', surface: '#eef3fa' })
          else resolve({ color: '#141414', surface: '#f6f5f2' })
        } else {
          // Dark / medium scrimmed background -> luminous crisp text & deep harmonized surface
          if (warmth > 20) resolve({ color: '#fff8ea', surface: '#17120e' })
          else if (warmth < -20) resolve({ color: '#f2f7ff', surface: '#0f141e' })
          else resolve({ color: '#ffffff', surface: '#121212' })
        }
      } catch {
        resolve(fallback)
      }
    }
    img.onerror = () => {
      clearTimeout(timer)
      resolve(fallback)
    }
    img.src = src
  })
}

function setPageColors(album) {
  const themeId = getActiveThemeId(activeMemberId, themesMap)
  applyThemeToDocument(themeId)
  const { resolved: resolvedScheme, palette: schemePalette } = applyColorScheme(getColorSchemePref())
  const prefs = getActivePrefs()
  const root = document.documentElement
  const themeMeta = document.querySelector('meta[name="theme-color"]')
  const icon = document.querySelector('.brand img')
  const useDefaultCover = !activeBgDataUrl && !isDefaultBgHidden()
  const effectiveBgUrl = activeBgDataUrl || (useDefaultCover ? DEFAULT_HERO_BG : null)
  const hasBg = Boolean(effectiveBgUrl)

  const baseAppearancePrefs = useDefaultCover
    ? { ...prefs, bgOverlay: prefs.bgOverlay ?? 0.44, bgBlur: prefs.bgBlur ?? 0 }
    : prefs
  const isGuestBgOverride = Boolean(album && (document.body.dataset.guestView === '1' || page === 'case'))
  const albumStyleDecoded = album ? decodeAlbumStyleCfgLocal(album.audioMedia?.styleCfg || '') : null
  const albumStyle = album
    ? normalizeAlbumStyle({
        mood: album.mood ?? albumStyleDecoded.mood,
        textSize: album.textSize ?? albumStyleDecoded.textSize,
        fontStyle: album.fontStyle ?? albumStyleDecoded.fontStyle,
        bgOverlay: album.bgOverlay ?? albumStyleDecoded.bgOverlay,
        bgBlur: album.bgBlur ?? albumStyleDecoded.bgBlur,
      })
    : null
  const hasAlbumBgOverride =
    isGuestBgOverride && albumStyle && (albumStyle.bgOverlay !== 48 || albumStyle.bgBlur !== 0)
  const appearancePrefs = hasAlbumBgOverride
    ? {
        ...baseAppearancePrefs,
        bgOverlay: albumStyle.bgOverlay / 100,
        bgBlur: albumStyle.bgBlur,
      }
    : baseAppearancePrefs
  applyCustomAppearance(appearancePrefs, effectiveBgUrl, true, resolvedScheme)

  const hasCustomSurface = /^#[0-9a-fA-F]{6}$/.test(String(prefs.customSurface || '').trim())
  const hasCustomColor = /^#[0-9a-fA-F]{6}$/.test(String(prefs.customColor || '').trim())

  let surface = schemePalette.surface
  let color = schemePalette.color

  if (hasCustomSurface && !useDefaultCover) surface = prefs.customSurface.trim()
  if (hasCustomColor && !useDefaultCover) color = prefs.customColor.trim()

  root.style.setProperty('--surface', surface)
  root.style.setProperty('--color', color)
  if (themeMeta) themeMeta.content = schemePalette.metaColor || surface
  if (icon && icon.tagName === 'IMG') {
    if (!album && !hasBg && page !== 'work' && !hasCustomSurface && !hasCustomColor) icon.src = './mark.svg'
    else icon.src = markSvg(color, surface)
  }
  syncAmbientParticles()
}

if (typeof globalThis.matchMedia === 'function') {
  const schemeMq = globalThis.matchMedia('(prefers-color-scheme: light)')
  const handleSystemSchemeChange = () => {
    if (getColorSchemePref() === 'system') {
      setPageColors(getCurrentColorAlbum())
      if (isTopMenuOpen) syncTopMenuUI()
    }
  }
  if (typeof schemeMq.addEventListener === 'function') {
    schemeMq.addEventListener('change', handleSystemSchemeChange)
  }
}

function render(initial = false, keepScroll = false) {
  const savedY = window.scrollY || document.documentElement.scrollTop || 0
  entrances.disconnect()
  if (viewer.open) viewer.close()
  refreshProjects()
  updateBrandLabel()
  updateAudioQuickBtn()

  lastHash = location.hash
  const route = lastHash.slice(1) || 'work'
  const caseId = route.startsWith('case/') ? route.slice(5) : null
  const caseAlbum = caseId ? allAlbums.find((p) => p.id === caseId) : null
  const editId = route.startsWith('edit/') ? route.slice(5) : null
  const editAlbum = editId ? allAlbums.find((p) => p.id === editId) : null

  const from = page
  if (caseId) {
    page = 'case'
    const idx = projects.findIndex((p) => p.id === caseId)
    if (idx >= 0) current = idx
  } else if (editAlbum && isOwnedByCurrentMember(editAlbum) && !sampleMode) {
    page = 'edit'
    if (studioState.mode !== 'edit' || studioState.editingId !== editAlbum.id) {
      loadAlbumIntoStudio(editAlbum)
    }
  } else if (editId) {
    page = 'denied'
  } else {
    page = route
    if (page === 'post' && studioState.mode === 'edit') {
      resetStudioCreate()
    }
  }

  sign = 0
  quote = 0
  if (page === 'case' && !history.state?.origin) {
    history.replaceState({ ...history.state, origin: from === 'index' ? 'index' : 'work' }, '')
  }

  let activeAlbum = null
  if (page === 'case') {
    if (caseAlbum && (sampleMode || MemoryStore.canMemberAccessAlbum(caseAlbum, activeMemberId, memberLinks))) {
      activeAlbum = caseAlbum
    }
  }

  document.body.dataset.page = page
  document.body.classList.toggle('is-sample-preview', sampleMode)
  setPageColors(activeAlbum)
  syncSampleAlbumAtmosphere(activeAlbum)

  teardownFloatingSubmit()
  let name = 'Bản thân, Cặp đôi, Gia đình & Bạn thân'
  switch (page) {
    case 'work':
      main.innerHTML = work()
      if (projects.length) select(Math.min(current, projects.length - 1))
      name = context.state?.currentUser ? getMemberDisplay(activeMemberId) : ''
      break
    case 'index':
      main.innerHTML = `${renderSampleBanner()}${renderSyncWarningBanner()}${indexPage()}`
      name = 'Mục lục kỷ niệm'
      break
    case 'circle':
      main.innerHTML = `${renderSampleBanner()}${renderCirclePage()}`
      name = 'Liên kết & Chia sẻ'
      break
    case 'case':
      if (activeAlbum) {
        main.innerHTML = `${renderSampleBanner()}${renderSyncWarningBanner(activeAlbum)}${study(activeAlbum)}`
        name = activeAlbum.title
      } else {
        main.innerHTML = `${renderSampleBanner()}<div class="lost">
          <h1>Câu chuyện này đang riêng tư</h1>
          <p class="copy">${escapeHtml(getMemberDisplay(activeMemberId))} chưa có quyền xem hoặc chưa liên kết với chủ sở hữu của câu chuyện này.</p>
          <a href="#circle" class="action">Kiểm tra liên kết &amp; quyền chia sẻ →</a>
        </div>`
        name = 'Chưa có quyền xem'
      }
      break
    case 'denied':
      main.innerHTML = `${renderSampleBanner()}<div class="lost">
        <h1>Chỉ chủ sở hữu mới chỉnh sửa</h1>
        <p class="copy">Hãy chuyển sang tài khoản chủ sở hữu album để thay đổi nội dung hoặc quyền chia sẻ.</p>
        <a href="#work" class="action">Quay về trang chủ →</a>
      </div>`
      name = 'Không có quyền sửa'
      break
    case 'about':
      main.innerHTML = `${renderSampleBanner()}${about()}`
      name = 'Câu chuyện'
      break
    case 'post':
    case 'edit':
      main.innerHTML = `${renderSampleBanner()}${renderStudioPage()}`
      bindFloatingSubmit()
      name = page === 'edit' ? 'Sửa album' : 'Đăng ảnh'
      break
    case 'contact':
      main.innerHTML = `${renderSampleBanner()}${renderSyncWarningBanner()}${contact(guestbookNotes)}`
      name = 'Lưu bút'
      break
    default:
      main.innerHTML =
        '<div class="lost"><h1>Không tìm thấy trang</h1><a href="#work">Quay về trang chủ →</a></div>'
      name = 'Không tìm thấy trang'
  }

  document.title =
    page === 'work' && !context.state?.currentUser
      ? 'Lưu Kỷ Niệm — Lưu giữ trọn vẹn từng khoảnh khắc'
      : `${name} — Lưu Kỷ Niệm`
  photos = [...main.querySelectorAll('.zoom')]
  chapters = [...main.querySelectorAll('.chapter')]

  const { y, focus, jump: jumpTarget } = history.state ?? {}
  const link = focus && main.querySelectorAll('a')[focus - 1]
  if (keepScroll) {
    window.scrollTo({ top: savedY, behavior: 'instant' })
  } else {
    window.scrollTo({ top: y ?? 0, behavior: 'instant' })
    if (jumpTarget && y == null) document.getElementById(jumpTarget)?.scrollIntoView()
  }

  if (!initial) {
    const target =
      link ||
      (from === 'case' && page === 'index'
        ? main.querySelectorAll('.row')[current]
        : from === 'case' && page === 'work'
          ? main.querySelector('.slide')
          : jumpTarget
            ? document.getElementById(jumpTarget)
            : main)
    target?.focus({ preventScroll: true })
  }

  main.querySelectorAll('[data-enter]').forEach((el) => entrances.observe(el))
  updateChapters()
  updateCaseFabDock(activeAlbum)
  syncPrimaryNavCurrent()
  if (isTopMenuOpen) syncTopMenuUI()
  if (!ownerPreviewAlbum && !context.state?.guestView?.enabled && document.body.dataset.guestView !== '1') {
    if (page === 'work') {
      context.callFeature('tour', 'maybeOffer', null, 'home')
    } else if (page === 'post') {
      context.callFeature('tour', 'maybeOffer', null, 'post')
    } else {
      context.callFeature('tour', 'dismissAll', null)
    }
  }
}

function syncPrimaryNavCurrent() {
  const navKey = isTopMenuOpen
    ? 'profile'
    : page === 'post' || page === 'edit'
      ? 'post'
      : page === 'circle' || page === 'about' || page === 'contact'
        ? 'profile'
        : 'work'
  document.querySelectorAll('[data-primary-nav] [data-nav-key], [data-mobile-nav] [data-nav-key]').forEach((el) => {
    if (el.dataset.navKey === navKey) el.setAttribute('aria-current', 'page')
    else el.removeAttribute('aria-current')
  })
}

history.scrollRestoration = 'manual'
let navigation = 0
function changePage() {
  if (ownerPreviewAlbum) {
    cleanupOwnerOrDraftPreview({ restoreAudio: true })
  }
  const id = ++navigation
  document.querySelector('#intro')?.remove()
  transition?.skipTransition()
  if (!reduced.matches && document.startViewTransition) {
    transition = document.startViewTransition(() => {
      if (id === navigation) render()
    })
    transition.ready.catch((error) => {
      if (error.name !== 'AbortError') console.error(error)
    })
  } else {
    render()
  }
}
window.addEventListener('hashchange', changePage)

function turnSign() {
  const buttons = [...main.querySelectorAll('.stack button')]
  if (buttons.length <= 1) return
  sign = (sign + 1) % buttons.length
  buttons.forEach((b, i) => {
    const card = (i - sign + buttons.length) % buttons.length
    b.style.setProperty('--card', card)
    b.style.zIndex = String(buttons.length - card)
    if (card > 3) {
      b.dataset.stackHidden = '1'
    } else {
      delete b.dataset.stackHidden
    }
    b.inert = i !== sign
  })
  const label = main.querySelector('.flip span')
  const cardTitle = buttons[sign]?.dataset.cardTitle || quickCards[sign]?.[1] || 'Kỷ niệm'
  if (label) label.textContent = `${num(sign + 1)} / ${cardTitle}`
}

// Form submissions
main.addEventListener('submit', async (e) => {
  e.preventDefault()

  if (e.target.matches('[data-link-identifier-form]')) {
    const form = e.target
    const status = form.querySelector('[data-link-id-status]')
    if (sampleMode) {
      if (status) status.textContent = 'Bạn đang xem Trang Mẫu (chỉ đọc). Hãy tạo trang riêng để kết nối thật.'
      return
    }
    const data = new FormData(form)
    const identifier = String(data.get('identifier') || '').trim().toLowerCase()
    const scope = SHARED_SCOPES.includes(String(data.get('scope'))) ? String(data.get('scope')) : circleScope
    if (!identifier) {
      if (status) status.textContent = 'Vui lòng nhập Gmail hoặc tên đăng nhập.'
      return
    }
    try {
      const authFeat = context.getFeature('auth')
      const session = authFeat?.getSession?.()
      if (session && !authFeat.isGmailVerified?.()) {
        if (status) status.textContent = 'Vui lòng liên kết Gmail cho tài khoản của bạn trước khi gửi lời mời.'
        authFeat.openLinkGmailModal?.()
        return
      }
      const found = await authFeat?.findUserByIdentifier?.(identifier)
      if (!found) {
        if (status) status.textContent = 'Chưa tìm thấy tài khoản khớp Gmail hoặc tên đăng nhập này.'
        return
      }
      let targetMember = userMembers.find(
        (m) =>
          (found.uid && m.uid === found.uid) ||
          (found.id && m.id === found.id) ||
          (found.gmail && m.gmail && m.gmail.toLowerCase() === found.gmail.toLowerCase()) ||
          (found.username && m.username && m.username.toLowerCase() === found.username.toLowerCase()),
      )
      if (!targetMember) {
        const added = await MemoryStore.addMember({
          id: found.uid ? 'member-' + found.uid.slice(0, 12) : undefined,
          name: found.displayName || identifier.split('@')[0],
          code: found.code || identifier.charAt(0).toUpperCase(),
          role: 'Liên kết',
          gmail: identifier.includes('@') ? identifier : found.gmail || '',
          username: identifier.includes('@') ? found.username || '' : identifier,
        })
        userMembers = added.members
        members = userMembers
        targetMember = added.member
      }
      if (targetMember.id === activeMemberId) {
        if (status) status.textContent = 'Đây chính là tài khoản của bạn.'
        return
      }
      if (session?.isCloud && found.uid && MemoryStore.auth?.createLinkInvite) {
        await MemoryStore.auth.createLinkInvite({
          scope,
          targetUid: found.uid,
          aName: getMemberById(activeMemberId).name,
          bName: targetMember.name,
        }).catch(() => {})
      }
      userMemberLinks = await MemoryStore.requestLink(scope, activeMemberId, targetMember.id)
      memberLinks = userMemberLinks
      form.reset()
      render(true, true)
      const stEl = main.querySelector('[data-link-id-status]')
      if (stEl) stEl.textContent = 'Đã gửi lời mời liên kết tới ' + targetMember.name + ' trong ngăn ' + getScopeLabel(scope) + '.'
    } catch (err) {
      if (status) status.textContent = err?.message || 'Không thể gửi lời mời liên kết.'
    }
    return
  }

  if (e.target.matches('[data-add-member-form]')) {
    const form = e.target
    const status = form.querySelector('[data-member-status]')
    if (sampleMode) {
      if (status) status.textContent = 'Trang Mẫu chỉ đọc — đăng nhập để thêm thành viên thật.'
      return
    }
    const data = new FormData(form)
    try {
      const res = await MemoryStore.addMember({
        name: data.get('name'),
        code: data.get('code'),
        role: data.get('role'),
      })
      userMembers = res.members
      members = userMembers
      form.reset()
      render(true)
      const st = main.querySelector('[data-member-status]')
      if (st) st.textContent = `Đã thêm thành viên ${res.member.name} (${res.member.code}).`
    } catch (err) {
      if (status) status.textContent = err.message || 'Không thể thêm thành viên.'
    }
    return
  }

  if (e.target.matches('[data-guestbook-form]')) {
    const form = e.target
    const status = form.querySelector('[role=status]')
    const data = new FormData(form)
    if (sampleMode) {
      if (status) status.textContent = 'Bạn đang xem trang mẫu (chỉ đọc). Hãy quay về trang của tôi để gửi lưu bút thật.'
      return
    }
    const guard = await enforceActionGuard('guestbook', { actorKey: activeMemberId })
    if (!guard.allowed) {
      if (status) status.textContent = guard.message
      return
    }
    try {
      const entry = await MemoryStore.addNote({
        sender: data.get('sender'),
        relation: data.get('relation'),
        message: data.get('note'),
        stamp: sign,
      })
      userGuestbookNotes = await MemoryStore.getGuestbook()
      syncActiveDataset()
      const gridEl = main.querySelector('[data-notes-grid]')
      if (gridEl) gridEl.innerHTML = renderGuestbookCards(guestbookNotes)
      const headEl = main.querySelector('.saved-notes-head h2')
      if (headEl) headEl.textContent = `Những dòng đã lưu (${num(guestbookNotes.length)})`
      form.reset()
      if (status) {
        status.textContent = entry.cloudError
          ? `Đã lưu lời nhắn của ${entry.sender} (sẽ tự đồng bộ khi có mạng).`
          : `Đã lưu & ghim lời nhắn của ${entry.sender} lên sổ lưu bút!`
      }
      setSyncStatus(entry.cloudError ? 'Đã lưu tạm' : 'Đã lưu', 2500)
    } catch (err) {
      if (status) status.textContent = err.message || 'Không thể lưu lời nhắn.'
    }
    return
  }

  if (e.target.matches('[data-append-form]')) {
    const status = e.target.querySelector('[data-studio-status]')
    const targetId = e.target.elements.namedItem('targetAlbumId').value
    if (!studioState.photos.length) {
      if (status) status.textContent = 'Vui lòng chọn ít nhất 1 ảnh, video hoặc dán link video để thêm vào album.'
      return
    }
    try {
      if (sampleMode) {
        if (status) status.textContent = 'Trang mẫu chỉ đọc — hãy quay về trang của tôi để thêm nội dung.'
        return
      }
      setSyncStatus('Đang đồng bộ…')
      const appendRes = await MemoryStore.addPhotosToAlbum(targetId, studioState.photos)
      userAlbums = await hydrateLoadedAlbums(await MemoryStore.getAllAlbums())
      syncActiveDataset()
      refreshProjects()
      studioState.photos = []
      studioState.status = ''
      setSyncStatus(appendRes?.cloudError ? 'Đã lưu tạm' : 'Đã lưu', 2500)
      history.pushState({}, '', '#case/' + targetId)
      changePage()
    } catch (err) {
      if (status) status.textContent = err.message || 'Không thể thêm ảnh/video.'
    }
    return
  }

  if (e.target.matches('[data-studio-form]')) {
    const form = e.target
    const status = form.querySelector('[data-studio-status]')
    const snapshot = readStudioFormSnapshot(form)
    const rawFormTitle = String(new FormData(form).get('title') || '').trim()
    const hasTextDraft = Boolean(
      snapshot.story || snapshot.lead || snapshot.quote || rawFormTitle,
    )
    if (!studioState.photos.length && !hasTextDraft) {
      const msg = 'Hãy thêm ít nhất 1 ảnh/video, hoặc nhập Tiêu đề / Nội dung chữ để đăng bài Thư tay.'
      if (status) status.textContent = msg
      showStudioToast(msg, 'error')
      return
    }
    if (!context.state?.currentUser) {
      guestDraftSnapshot = snapshot
      guestDraftReturnScroll = window.scrollY || 0
      enterGuestDraftPreview(snapshot)
      return
    }
    await publishStudioDraft(snapshot, { statusEl: status })
  }
})

function readStudioFormSnapshot(form) {
  const data = new FormData(form)
  const dateVal = String(data.get('date') || new Date().toISOString().slice(0, 10))
  const rawTitle = String(data.get('title') || '').trim()
  const formattedDate =
    typeof MemoryStore.formatVietnameseDate === 'function'
      ? MemoryStore.formatVietnameseDate(dateVal)
      : dateVal
  const title = rawTitle || `${CATEGORY_MAP[studioState.category] || 'Kỷ niệm'} · ${formattedDate}`
  const rawAudioUrl = String(data.get('audioUrl') ?? studioState.audioUrl ?? '').trim()
  const rawAudioName = String(data.get('audioName') ?? studioState.audioName ?? '').trim().slice(0, 120)
  const rawUnlockAt = String(data.get('unlockAt') ?? studioState.unlockAt ?? '').trim()
  const parsedUnlockMs = rawUnlockAt ? Date.parse(rawUnlockAt) : NaN
  const unlockAt = Number.isFinite(parsedUnlockMs) && parsedUnlockMs > 0
    ? new Date(parsedUnlockMs).toISOString()
    : ''
  const unlockHint = unlockAt
    ? String(data.get('unlockHint') ?? studioState.unlockHint ?? '').trim().slice(0, 140)
    : ''
  const styleObj = normalizeAlbumStyle({
    mood: studioState.mood,
    textSize: studioState.textSize,
    fontStyle: studioState.fontStyle,
    bgOverlay: data.get('bgOverlay') ?? studioState.bgOverlay,
    bgBlur: data.get('bgBlur') ?? studioState.bgBlur,
  })
  return {
    dateVal,
    title,
    location: String(data.get('location') ?? studioState.location ?? 'Việt Nam').trim(),
    people: String(data.get('people') ?? studioState.people ?? '').trim(),
    lead: String(data.get('lead') ?? studioState.lead ?? '').trim(),
    story: String(data.get('story') ?? studioState.story ?? '').trim(),
    quote: String(data.get('quote') ?? studioState.quote ?? '').trim(),
    audioUrl: rawAudioUrl,
    audioName: rawAudioName,
    unlockAt,
    unlockHint,
    mood: styleObj.mood,
    textSize: styleObj.textSize,
    fontStyle: styleObj.fontStyle,
    bgOverlay: styleObj.bgOverlay,
    bgBlur: styleObj.bgBlur,
  }
}

function buildGuestDraftAlbum(snapshot) {
  const palette = PALETTES[studioState.paletteIndex] || PALETTES[0]
  const year = Number(snapshot.dateVal.slice(0, 4)) || new Date().getFullYear()
  const pickDraftSrc = (ph) =>
    ph?.previewSrc ||
    (typeof ph?.remoteSrc === 'string' ? ph.remoteSrc : '') ||
    (typeof ph?.src === 'string' ? ph.src : '') ||
    ''
  const pickDraftPoster = (ph) =>
    ph?.posterPreview ||
    (typeof ph?.posterRemote === 'string' ? ph.posterRemote : '') ||
    (typeof ph?.poster === 'string' ? ph.poster : '') ||
    ''
  const coverPhoto = studioState.photos[studioState.coverIndex] || studioState.photos[0] || null
  const coverIsVideo = Boolean(coverPhoto && isVideoLikeType(inferMediaType(coverPhoto)))
  const draftCover = coverPhoto
    ? coverIsVideo
      ? pickDraftPoster(coverPhoto)
      : pickDraftSrc(coverPhoto)
    : ''
  const draftUnlockAt = String(snapshot.unlockAt || '').trim()
  const draftUnlockHint = draftUnlockAt ? String(snapshot.unlockHint || '').trim().slice(0, 140) : ''
  const draftStyle = normalizeAlbumStyle({
    mood: snapshot.mood ?? studioState.mood,
    textSize: snapshot.textSize ?? studioState.textSize,
    fontStyle: snapshot.fontStyle ?? studioState.fontStyle,
    bgOverlay: snapshot.bgOverlay ?? studioState.bgOverlay,
    bgBlur: snapshot.bgBlur ?? studioState.bgBlur,
  })
  const draftStyleCfg = encodeAlbumStyleCfgLocal(draftStyle)
  const audioMedia =
    snapshot.audioUrl && /^(https:\/\/|\.\/|preset:\/\/[a-z0-9-]+$)/i.test(snapshot.audioUrl)
      ? {
          url: snapshot.audioUrl,
          name: snapshot.audioName || 'Nhạc nền',
          ...(isPresetAudioUrl(snapshot.audioUrl) ? { mimeType: 'audio/preset' } : {}),
          ...(draftUnlockAt ? { unlockAt: draftUnlockAt } : {}),
          ...(draftUnlockHint ? { unlockHint: draftUnlockHint } : {}),
          ...(draftStyleCfg ? { styleCfg: draftStyleCfg } : {}),
        }
      : draftUnlockAt || draftStyleCfg
        ? {
            url: '',
            name: '',
            ...(draftUnlockAt ? { unlockAt: draftUnlockAt } : {}),
            ...(draftUnlockHint ? { unlockHint: draftUnlockHint } : {}),
            ...(draftStyleCfg ? { styleCfg: draftStyleCfg } : {}),
          }
        : null
  const activePrefsForDraft = getActivePrefs()
  const resolvedParticle = studioState.particleType
    ? studioState.particleType
    : activePrefsForDraft?.particlesEnabled
      ? String(activePrefsForDraft.particleType || 'petals')
      : 'off'
  const cleanParticle = ['off', 'petals', 'snow', 'leaves', 'dust', 'fireflies'].includes(resolvedParticle)
    ? resolvedParticle
    : 'off'
  return {
    id: 'guest-draft-preview',
    storyNo: 1,
    ownerId: 'guest-trial',
    ownerDisplay: snapshot.people || 'Bạn',
    shareMode: 'private',
    allowedMembers: [],
    allowPhotoReuse: false,
    title: snapshot.title,
    category: studioState.category,
    categoryLabel: CATEGORY_MAP[studioState.category] || 'Kỷ niệm',
    year,
    date: snapshot.dateVal,
    location: snapshot.location || 'Việt Nam',
    people: snapshot.people || 'Bạn',
    surface: palette.surface,
    color: palette.color,
    cover: draftCover,
    audioMedia,
    unlockAt: draftUnlockAt,
    unlockHint: draftUnlockHint,
    mood: draftStyle.mood,
    textSize: draftStyle.textSize,
    fontStyle: draftStyle.fontStyle,
    bgOverlay: draftStyle.bgOverlay,
    bgBlur: draftStyle.bgBlur,
    particleType: cleanParticle,
    alt: coverPhoto?.caption || snapshot.title,
    lead: snapshot.lead || snapshot.title,
    story: snapshot.story || '',
    quote: snapshot.quote || '',
    gallery: studioState.photos.map((ph) => {
      const type = inferMediaType(ph)
      const poster = pickDraftPoster(ph)
      return {
        type,
        src: pickDraftSrc(ph),
        ...(poster ? { poster } : {}),
        caption: ph.credit ? `${ph.caption || snapshot.title} (từ ${ph.credit})` : ph.caption || snapshot.title,
        alt: ph.caption || snapshot.title,
        credit: ph.credit || '',
      }
    }),
    __isOwnerPreview: true,
    __isGuestDraftPreview: true,
  }
}

function enterGuestDraftPreview(snapshot) {
  const draftAlbum = buildGuestDraftAlbum(snapshot)
  ownerPreviewAlbum = draftAlbum
  teardownFloatingSubmit()
  savedAudioRecBeforeDraft = activeAudioRec
  savedAudioPlayingBeforeDraft = isAudioPlaying
  const draftAudioUrl = String(draftAlbum.audioMedia?.url || '').trim()
  const hasAudio = Boolean(draftAudioUrl)
  if (hasAudio) {
    activeAudioRec = {
      url: draftAudioUrl,
      name: draftAlbum.audioMedia?.name || 'Nhạc nền',
      mimeType: draftAlbum.audioMedia?.mimeType || '',
    }
    syncAudioElement(false)
  } else {
    stopPresetTrack()
    if (bgAudioEl) bgAudioEl.pause()
    activeAudioRec = null
    isAudioPlaying = false
  }
  audioAutoplayBlocked = false
  guestParticleOverride = draftAlbum.particleType || 'off'

  document.body.dataset.page = 'case'
  document.body.dataset.guestView = '1'
  document.body.dataset.guestDraft = '1'
  document.documentElement.classList.add('is-public-guest-view')
  const menuBtn = document.querySelector('[data-toggle-top-menu]')
  if (menuBtn) menuBtn.hidden = true
  if (caseFabEl) caseFabEl.hidden = true
  updateAudioQuickBtn()
  const audioBtn = document.querySelector('[data-audio-toggle]')
  if (audioBtn) audioBtn.hidden = !hasAudio

  setPageColors(draftAlbum)
  syncAmbientParticles()
  main.innerHTML = study(draftAlbum)
  photos = [...main.querySelectorAll('.zoom')]
  chapters = [...main.querySelectorAll('.chapter')]
  main.querySelectorAll('[data-enter]').forEach((el) => entrances.observe(el))
  updateChapters()
  window.scrollTo({ top: 0, behavior: 'instant' })
  mountGuestUnboxCard(draftAlbum, hasAudio)
}

function cleanupOwnerOrDraftPreview({ restoreAudio = false } = {}) {
  const wasDraft = Boolean(ownerPreviewAlbum?.__isGuestDraftPreview)
  clearCapsuleTimer()
  ownerPreviewAlbum = null
  delete document.body.dataset.guestView
  delete document.body.dataset.guestDraft
  document.getElementById('guest-unbox-overlay')?.remove()
  document.documentElement.classList.remove('has-guest-unbox')
  if (wasDraft) {
    document.documentElement.classList.remove('is-public-guest-view')
    guestParticleOverride = null
    if (restoreAudio) {
      stopPresetTrack()
      if (bgAudioEl) bgAudioEl.pause()
      isAudioPlaying = false
      audioAutoplayBlocked = false
      activeAudioRec = savedAudioRecBeforeDraft
      savedAudioRecBeforeDraft = null
      savedAudioPlayingBeforeDraft = false
      updateAudioQuickBtn()
    }
  }
  const menuBtn = document.querySelector('[data-toggle-top-menu]')
  if (menuBtn) menuBtn.hidden = false
  const audioBtn = document.querySelector('[data-audio-toggle]')
  if (audioBtn) {
    audioBtn.hidden = !Boolean(
      activeAudioRec && (activeAudioRec.blob || activeAudioRec.dataUrl || activeAudioRec.url),
    )
  }
  if (wasDraft) {
    syncAmbientParticles()
  }
}

async function publishStudioDraft(snapshot, { statusEl = null, fromGuestDraft = false } = {}) {
  const status = statusEl || main.querySelector('[data-studio-status]')
  const hasTextContent = Boolean(
    String(snapshot?.story || '').trim() ||
      String(snapshot?.lead || '').trim() ||
      String(snapshot?.quote || '').trim() ||
      String(snapshot?.title || '').trim(),
  )
  if (!studioState.photos.length && !hasTextContent) {
    const msg = 'Hãy thêm ít nhất 1 ảnh/video, hoặc nhập Tiêu đề / Nội dung chữ để đăng bài Thư tay.'
    if (status) status.textContent = msg
    showStudioToast(msg, 'error')
    return false
  }
  const dateVal = snapshot?.dateVal || new Date().toISOString().slice(0, 10)
  const title = snapshot?.title || `${CATEGORY_MAP[studioState.category] || 'Kỷ niệm'} · ${dateVal}`
  const isEdit = !fromGuestDraft && studioState.mode === 'edit' && studioState.editingId
  if (!isEdit) {
    const roomGuard = await enforceActionGuard('createRoom', { actorKey: activeMemberId })
    if (!roomGuard.allowed) {
      if (status) status.textContent = roomGuard.message
      showStudioToast(roomGuard.message, 'error')
      return false
    }
  }
  if (fromGuestDraft) {
    showStudioToast('Đang lưu kỷ niệm của bạn lên Cloud…', 'info', 4000)
  }
  const draftPhotos = studioState.photos.filter((ph) => ph?.isLocalDraft && ph?.file)
  if (draftPhotos.length) {
    const isEncryptedDraft = studioState.mediaVisibility === 'encrypted' || studioState.category === 'solo'
    for (let i = 0; i < draftPhotos.length; i++) {
      const ph = draftPhotos[i]
      const isVid = inferMediaType(ph) === 'video'
      const progressMsg = `Đang tải ${isVid ? 'video' : 'ảnh'} bản nháp lên Cloud (${i + 1}/${draftPhotos.length})…`
      if (status) status.textContent = progressMsg
      if (fromGuestDraft) showStudioToast(progressMsg, 'info', 3000)
      try {
        const mediaRecord = await MemoryStore.uploadMedia(ph.file, {
          visibility: isEncryptedDraft ? 'encrypted' : 'public',
          mimeType: ph.file.type || (isVid ? 'video/mp4' : 'image/webp'),
          skipSanitize: true,
        })
        const permanentUrl =
          mediaRecord.url && !String(mediaRecord.url).startsWith('blob:')
            ? String(mediaRecord.url)
            : ''
        const oldBlob = ph.previewSrc
        ph.src = permanentUrl
        ph.remoteSrc = permanentUrl
        ph.previewSrc = isEncryptedDraft || !permanentUrl
          ? await MemoryStore.getMediaUrl(mediaRecord)
          : permanentUrl
        ph.media = mediaRecord
        if (isVid && ph.posterFile) {
          try {
            const posterRec = await MemoryStore.uploadMedia(ph.posterFile, {
              visibility: isEncryptedDraft ? 'encrypted' : 'public',
              mimeType: ph.posterFile.type || 'image/webp',
              skipSanitize: true,
            })
            const oldPosterBlob = ph.posterPreview
            const permPoster =
              posterRec.url && !String(posterRec.url).startsWith('blob:')
                ? String(posterRec.url)
                : ''
            ph.poster = permPoster
            ph.posterRemote = permPoster
            ph.posterPreview = isEncryptedDraft || !permPoster
              ? await MemoryStore.getMediaUrl(posterRec)
              : permPoster
            if (oldPosterBlob && oldPosterBlob.startsWith('blob:') && oldPosterBlob !== ph.posterPreview) {
              try { URL.revokeObjectURL(oldPosterBlob) } catch { /* ignore */ }
            }
          } catch {
            // Bỏ qua lỗi tải ảnh bìa phụ nếu video chính đã lên thành công
          }
          delete ph.posterFile
        }
        delete ph.file
        ph.isLocalDraft = false
        if (oldBlob && oldBlob.startsWith('blob:') && oldBlob !== ph.previewSrc) {
          try { URL.revokeObjectURL(oldBlob) } catch { /* ignore */ }
        }
      } catch (err) {
        const errMsg = `Không tải được ${isVid ? 'video' : 'ảnh'} bản nháp "${ph.caption || 'tệp'}": ${err?.message || 'lỗi kết nối'}.`
        if (status) status.textContent = errMsg
        showStudioToast(errMsg, 'error', 4600)
        return false
      }
    }
  }
  const palette = PALETTES[studioState.paletteIndex] || PALETTES[0]
  const year = Number(dateVal.slice(0, 4)) || new Date().getFullYear()
  const existing = isEdit ? allAlbums.find((p) => p.id === studioState.editingId) : null
  const id = isEdit
    ? studioState.editingId
    : `${MemoryStore.slugify(title)}-${generateSecureId('', 20)}`
  const nextStoryNo =
    existing?.storyNo ||
    allAlbums.reduce((max, a) => Math.max(max, Number(a.storyNo || 0)), 0) + 1

  const isSolo = studioState.category === 'solo'
  const pickPermanentSrc = (ph) =>
    (typeof ph?.remoteSrc === 'string' && !ph.remoteSrc.startsWith('blob:') ? ph.remoteSrc : '') ||
    (typeof ph?.src === 'string' && !ph.src.startsWith('blob:') ? ph.src : '') ||
    (ph?.media?.url && !String(ph.media.url).startsWith('blob:') ? String(ph.media.url) : '') ||
    ''
  const pickPermanentPoster = (ph) =>
    (typeof ph?.posterRemote === 'string' && !ph.posterRemote.startsWith('blob:') ? ph.posterRemote : '') ||
    (typeof ph?.poster === 'string' && !ph.poster.startsWith('blob:') ? ph.poster : '') ||
    ''
  const coverPhoto = studioState.photos[studioState.coverIndex] || studioState.photos[0] || null
  const coverIsVideo = Boolean(coverPhoto && isVideoLikeType(inferMediaType(coverPhoto)))
  const coverUrl = coverPhoto
    ? coverIsVideo
      ? pickPermanentPoster(coverPhoto)
      : pickPermanentSrc(coverPhoto)
    : ''
  const rawAudioUrl = String(snapshot?.audioUrl || '').trim()
  const rawAudioName = String(snapshot?.audioName || '').trim().slice(0, 120)
  const rawUnlockAt = String(snapshot?.unlockAt || '').trim()
  const parsedUnlockMs = rawUnlockAt ? Date.parse(rawUnlockAt) : NaN
  const unlockAt = Number.isFinite(parsedUnlockMs) && parsedUnlockMs > 0
    ? new Date(parsedUnlockMs).toISOString()
    : ''
  const unlockHint = unlockAt ? String(snapshot?.unlockHint || '').trim().slice(0, 140) : ''
  const saveStyle = normalizeAlbumStyle({
    mood: snapshot?.mood ?? studioState.mood,
    textSize: snapshot?.textSize ?? studioState.textSize,
    fontStyle: snapshot?.fontStyle ?? studioState.fontStyle,
    bgOverlay: snapshot?.bgOverlay ?? studioState.bgOverlay,
    bgBlur: snapshot?.bgBlur ?? studioState.bgBlur,
  })
  const saveStyleCfg = encodeAlbumStyleCfgLocal(saveStyle)
  const audioMedia =
    rawAudioUrl && /^(https:\/\/|\.\/|preset:\/\/[a-z0-9-]+$)/i.test(rawAudioUrl)
      ? {
          url: rawAudioUrl,
          name: rawAudioName || existing?.audioMedia?.name || 'Nhạc nền',
          ...(isPresetAudioUrl(rawAudioUrl)
            ? { mimeType: 'audio/preset' }
            : existing?.audioMedia?.mimeType
              ? { mimeType: existing.audioMedia.mimeType }
              : {}),
          ...(unlockAt ? { unlockAt } : {}),
          ...(unlockHint ? { unlockHint } : {}),
          ...(saveStyleCfg ? { styleCfg: saveStyleCfg } : {}),
        }
      : unlockAt || saveStyleCfg
        ? {
            url: '',
            name: '',
            ...(unlockAt ? { unlockAt } : {}),
            ...(unlockHint ? { unlockHint } : {}),
            ...(saveStyleCfg ? { styleCfg: saveStyleCfg } : {}),
          }
        : null
  const activePrefsForSave = getActivePrefs()
  const resolvedParticle = studioState.particleType
    ? studioState.particleType
    : activePrefsForSave?.particlesEnabled
      ? String(activePrefsForSave.particleType || 'petals')
      : 'off'
  const ownerDisplayVal = String(
    existing?.ownerDisplay ||
      context.state?.currentUser?.displayName ||
      getMemberDisplay(activeMemberId) ||
      '',
  )
    .trim()
    .slice(0, 80)
  const album = {
    ...(existing || {}),
    id,
    storyNo: nextStoryNo,
    ownerId:
      existing?.ownerId ||
      (context.state?.currentUser?.isCloud && context.state?.currentUser?.uid
        ? context.state.currentUser.uid
        : activeMemberId),
    ownerDisplay: ownerDisplayVal,
    shareMode: isSolo ? 'private' : studioState.shareMode,
    allowedMembers:
      !isSolo && studioState.shareMode === 'selected' ? [...studioState.allowedMembers] : [],
    allowPhotoReuse: isSolo ? false : Boolean(studioState.allowPhotoReuse),
    title,
    category: studioState.category,
    categoryLabel: CATEGORY_MAP[studioState.category] || 'Kỷ niệm',
    year,
    date: dateVal,
    location: String(snapshot?.location || 'Việt Nam').trim(),
    people: String(snapshot?.people || getMemberDisplay(activeMemberId)).trim(),
    surface: palette.surface,
    color: palette.color,
    cover: coverUrl,
    coverMedia: coverIsVideo ? null : coverPhoto?.media || null,
    audioMedia,
    unlockAt,
    unlockHint,
    mood: saveStyle.mood,
    textSize: saveStyle.textSize,
    fontStyle: saveStyle.fontStyle,
    bgOverlay: saveStyle.bgOverlay,
    bgBlur: saveStyle.bgBlur,
    particleType: ['off', 'petals', 'snow', 'leaves', 'dust', 'fireflies'].includes(resolvedParticle)
      ? resolvedParticle
      : 'off',
    mediaVisibility: isSolo ? 'encrypted' : studioState.mediaVisibility || 'public',
    alt: coverPhoto?.caption || title,
    lead: String(snapshot?.lead || title).trim(),
    story: String(snapshot?.story || '').trim(),
    quote: String(snapshot?.quote || '').trim(),
    gallery: studioState.photos.map((ph) => {
      const type = inferMediaType(ph)
      const poster = pickPermanentPoster(ph)
      return {
        type,
        src: pickPermanentSrc(ph),
        ...(poster ? { poster } : {}),
        caption: ph.credit ? `${ph.caption || title} (từ ${ph.credit})` : ph.caption || title,
        alt: ph.caption || title,
        credit: ph.credit || '',
        media: ph.media || null,
      }
    }),
  }

  try {
    setSyncStatus('Đang đồng bộ…')
    const saved = await MemoryStore.saveAlbum(album)
    sampleMode = false
    guestDraftSnapshot = null
    userAlbums = await hydrateLoadedAlbums(await MemoryStore.getAllAlbums())
    syncActiveDataset()
    refreshProjects()
    resetStudioCreate(studioState.category)
    setSyncStatus(saved?.cloudError ? 'Đã lưu tạm' : 'Đã lưu', 2500)
    history.pushState({}, '', '#case/' + id)
    changePage()
    return true
  } catch (err) {
    const errText = err.message || 'Không thể lưu album. Hãy thử giảm số ảnh.'
    if (status) status.textContent = errText
    if (fromGuestDraft) showStudioToast(errText, 'error', 4600)
    return false
  }
}

// Click handlers
document.addEventListener('click', async (e) => {
  if (e.target === viewer) {
    viewer.close()
    return
  }
  const link = e.target.closest('a[href^="#"]')
  if (link && !e.altKey && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
    e.preventDefault()
    if (isTopMenuOpen) closeTopMenu()
    const focus = [...main.querySelectorAll('a')].indexOf(link) + 1
    if (link.hash === location.hash || (!location.hash && link.hash === '#work')) {
      if (page === 'work' && current !== 0) select(0, -1)
      moveTo(document.querySelector('header'))
      return
    }
    history.replaceState({ ...history.state, y: scrollY, focus }, '')
    const origin = link.matches('.next') ? history.state?.origin : undefined
    history.pushState({ jump: link.dataset.jump, origin }, '', link.hash)
    changePage()
    return
  }

  // Account / Gmail security / Studio encryption visibility actions
  if (e.target.closest('[data-auth-signout]')) {
    if (isTopMenuOpen) closeTopMenu()
    await context.getFeature('auth')?.signOut?.()
    return
  }
  if (e.target.closest('[data-auth-open-link]')) {
    if (isTopMenuOpen) closeTopMenu()
    context.getFeature('auth')?.openLinkGmailModal?.()
    return
  }
  if (e.target.closest('[data-open-admin]')) {
    if (isTopMenuOpen) closeTopMenu()
    const user = await MemoryStore.auth?.getCurrentAuthUser?.()
    const isGoogle = (user?.providerData || []).some((p) => p?.providerId === 'google.com')
    const ok = isGoogle && Boolean(await MemoryStore.admin?.checkIsServerAdmin?.())
    if (!ok) {
      if (context.state) context.state.isServerAdmin = false
      MemoryStore.setCloudSession?.({ enabled: Boolean(user?.uid), uid: user?.uid || null, isAdmin: false })
      showStudioToast('Chỉ tài khoản Google Admin đã xác thực mới có quyền mở khu vực Quản trị.', 'error', 3600)
      return
    }
    MemoryStore.setCloudSession?.({ enabled: true, uid: user.uid, isAdmin: true })
    if (context.state) context.state.isServerAdmin = true
    await context.getService('adminPortal')?.open?.(user, { preVerified: true })
    return
  }
  if (e.target.closest('[data-open-account]')) {
    if (isTopMenuOpen) closeTopMenu()
    context.getFeature('auth')?.openAccountModal?.()
    return
  }
  if (e.target.closest('[data-open-plans]')) {
    if (isTopMenuOpen) closeTopMenu()
    return
  }
  if (e.target.closest('[data-open-auth]')) {
    if (isTopMenuOpen) closeTopMenu()
    return
  }
  if (e.target.closest('[data-open-menu-trial]')) {
    openTopMenu('[aria-label="Sửa giao diện"]')
    return
  }
  const tryCreateBtn = e.target.closest('[data-try-create-post]')
  if (tryCreateBtn) {
    if (sampleMode) {
      sampleMode = false
      current = 0
      document.body?.classList.remove('is-sample-preview')
      syncActiveDataset()
      refreshProjects()
    }
    if (isTopMenuOpen) closeTopMenu()
    history.pushState({}, '', '#post')
    changePage()
    return
  }

  const visBtn = e.target.closest('[data-studio-visibility]')
  if (visBtn) {
    const advEl = main.querySelector('[data-studio-advanced]')
    if (advEl) studioState.advancedOpen = advEl.open
    studioState.mediaVisibility = visBtn.dataset.studioVisibility === 'encrypted' ? 'encrypted' : 'public'
    render(true, true)
    return
  }

  const studioPaletteBtn = e.target.closest('[data-studio-palette]')
  if (studioPaletteBtn) {
    const idx = Number(studioPaletteBtn.dataset.studioPalette)
    if (Number.isInteger(idx) && PALETTES[idx]) {
      studioState.paletteIndex = idx
      main.querySelectorAll('[data-studio-palette]').forEach((el) => {
        el.setAttribute('aria-pressed', Number(el.dataset.studioPalette) === idx ? 'true' : 'false')
      })
      syncStudioPreview()
      showStudioToast(`Đã đổi bảng màu: ${PALETTES[idx].name}`, 'success', 2200)
    }
    return
  }

  const studioPresetTrackBtn = e.target.closest('[data-studio-preset-track]')
  if (studioPresetTrackBtn) {
    const pickedId = studioPresetTrackBtn.dataset.studioPresetTrack || 'off'
    const track = getPresetTracks().find((t) => t.id === pickedId) || null
    studioState.audioUrl = track ? track.url : ''
    studioState.audioName = track ? track.name : ''
    const urlInput = main.querySelector('[data-studio-form] input[name="audioUrl"]')
    const nameInput = main.querySelector('[data-studio-form] input[name="audioName"]')
    if (urlInput) urlInput.value = studioState.audioUrl
    if (nameInput) nameInput.value = studioState.audioName
    main.querySelectorAll('[data-studio-preset-track]').forEach((el) => {
      const active = el.dataset.studioPresetTrack === pickedId
      el.setAttribute('aria-pressed', active ? 'true' : 'false')
    })
    const previewBtn = main.querySelector('[data-studio-audio-preview]')
    if (previewBtn) previewBtn.textContent = 'Nghe thử nhạc'
    stopPresetTrack()
    if (bgAudioEl) bgAudioEl.pause()
    isAudioPlaying = false
    syncStudioPreview()
    showStudioToast(
      track ? `Đã chọn nhạc: ${track.name}. Bấm “Nghe thử nhạc” để phát.` : 'Đã tắt nhạc nền cho album.',
      track ? 'success' : 'info',
      2600,
    )
    return
  }

  const studioParticleBtn = e.target.closest('[data-studio-particle]')
  if (studioParticleBtn) {
    const val = studioParticleBtn.dataset.studioParticle || 'off'
    const particleList = getParticleTypes()
    if (val === 'off') {
      studioState.particleType = 'off'
      main.querySelectorAll('[data-studio-particle]').forEach((el) => {
        el.setAttribute('aria-pressed', el.dataset.studioParticle === 'off' ? 'true' : 'false')
      })
      syncAmbientParticles()
      showStudioToast('Đã tắt hiệu ứng hạt bay.', 'info', 2000)
      await saveMemberPrefPatch({ particlesEnabled: false })
      syncTopMenuUI()
    } else if (particleList.some((p) => p.id === val)) {
      studioState.particleType = val
      main.querySelectorAll('[data-studio-particle]').forEach((el) => {
        el.setAttribute('aria-pressed', el.dataset.studioParticle === val ? 'true' : 'false')
      })
      syncAmbientParticles()
      const pName = particleList.find((p) => p.id === val)?.name || val
      showStudioToast(`Đã bật hiệu ứng: ${pName}`, 'success', 2200)
      await saveMemberPrefPatch({ particlesEnabled: true, particleType: val })
      syncTopMenuUI()
    }
    return
  }

  const studioViewBtn = e.target.closest('[data-studio-view]')
  if (studioViewBtn) {
    const nextView = studioViewBtn.dataset.studioView === 'preview' ? 'preview' : 'edit'
    studioState.mobileView = nextView
    const gridEl = main.querySelector('.studio-grid')
    if (gridEl) gridEl.dataset.mobileView = nextView
    main.querySelectorAll('[data-studio-view]').forEach((el) => {
      const active = el.dataset.studioView === nextView
      el.setAttribute('aria-selected', active ? 'true' : 'false')
      el.setAttribute('aria-pressed', active ? 'true' : 'false')
    })
    if (nextView === 'preview') syncStudioPreview()
    return
  }

  const studioCustomizeTabBtn = e.target.closest('[data-studio-customize-tab]')
  if (studioCustomizeTabBtn) {
    const nextTab = studioCustomizeTabBtn.dataset.studioCustomizeTab || 'mood'
    if (['mood', 'style', 'media', 'capsule'].includes(nextTab)) {
      studioState.customizeTab = nextTab
      main.querySelectorAll('[data-studio-customize-tab]').forEach((el) => {
        el.setAttribute('aria-selected', el.dataset.studioCustomizeTab === nextTab ? 'true' : 'false')
      })
      main.querySelectorAll('[data-studio-tab-panel]').forEach((panel) => {
        panel.hidden = panel.dataset.studioTabPanel !== nextTab
      })
    }
    return
  }

  const studioMoodBtn = e.target.closest('[data-studio-mood]')
  if (studioMoodBtn) {
    const moodId = studioMoodBtn.dataset.studioMood || ''
    const preset = getMoodPresets().find((m) => m.id === moodId)
    if (preset) {
      studioState.mood = preset.id
      const paletteIdx = PALETTES.findIndex((p) => p.id === preset.paletteId)
      if (paletteIdx >= 0) {
        studioState.paletteIndex = paletteIdx
        main.querySelectorAll('[data-studio-palette]').forEach((el) => {
          el.setAttribute('aria-pressed', Number(el.dataset.studioPalette) === paletteIdx ? 'true' : 'false')
        })
      }
      studioState.textSize = preset.textSize || 'md'
      main.querySelectorAll('[data-studio-text-size]').forEach((el) => {
        el.setAttribute('aria-pressed', el.dataset.studioTextSize === studioState.textSize ? 'true' : 'false')
      })
      studioState.fontStyle = preset.fontStyle || 'editorial'
      main.querySelectorAll('[data-studio-font-style]').forEach((el) => {
        el.setAttribute('aria-pressed', el.dataset.studioFontStyle === studioState.fontStyle ? 'true' : 'false')
      })
      studioState.bgOverlay = Math.max(0, Math.min(85, Math.round(Number(preset.bgOverlay ?? 48))))
      studioState.bgBlur = Math.max(0, Math.min(16, Math.round(Number(preset.bgBlur ?? 0))))
      const ovInput = main.querySelector('[data-studio-form] input[name="bgOverlay"]')
      const blInput = main.querySelector('[data-studio-form] input[name="bgBlur"]')
      const ovOut = main.querySelector('[data-studio-range-val="bgOverlay"]')
      const blOut = main.querySelector('[data-studio-range-val="bgBlur"]')
      if (ovInput) ovInput.value = String(studioState.bgOverlay)
      if (blInput) blInput.value = String(studioState.bgBlur)
      if (ovOut) ovOut.textContent = `${studioState.bgOverlay}%`
      if (blOut) blOut.textContent = `${studioState.bgBlur}px`

      studioState.audioUrl = String(preset.audioUrl || '')
      studioState.audioName = String(preset.audioName || '')
      const urlInput = main.querySelector('[data-studio-form] input[name="audioUrl"]')
      const nameInput = main.querySelector('[data-studio-form] input[name="audioName"]')
      if (urlInput) urlInput.value = studioState.audioUrl
      if (nameInput) nameInput.value = studioState.audioName
      const matchedTrack = getPresetTracks().find((t) => t.url === studioState.audioUrl)
      main.querySelectorAll('[data-studio-preset-track]').forEach((el) => {
        const key = el.dataset.studioPresetTrack
        el.setAttribute('aria-pressed', matchedTrack ? key === matchedTrack.id : key === 'off' ? 'true' : 'false')
      })
      stopPresetTrack()
      if (bgAudioEl) bgAudioEl.pause()
      isAudioPlaying = false
      const previewBtn = main.querySelector('[data-studio-audio-preview]')
      if (previewBtn) previewBtn.textContent = 'Nghe thử nhạc'

      studioState.particleType = String(preset.particleType || 'off')
      main.querySelectorAll('[data-studio-particle]').forEach((el) => {
        el.setAttribute('aria-pressed', el.dataset.studioParticle === studioState.particleType ? 'true' : 'false')
      })
      main.querySelectorAll('[data-studio-mood]').forEach((el) => {
        el.setAttribute('aria-pressed', el.dataset.studioMood === preset.id ? 'true' : 'false')
      })
      syncAmbientParticles()
      syncStudioPreview()
      showStudioToast(`Đã áp dụng mẫu: ${preset.name}`, 'success', 2400)
    }
    return
  }

  const studioTextSizeBtn = e.target.closest('[data-studio-text-size]')
  if (studioTextSizeBtn) {
    const val = studioTextSizeBtn.dataset.studioTextSize || 'md'
    if (['sm', 'md', 'lg'].includes(val)) {
      studioState.textSize = val
      main.querySelectorAll('[data-studio-text-size]').forEach((el) => {
        el.setAttribute('aria-pressed', el.dataset.studioTextSize === val ? 'true' : 'false')
      })
      syncStudioPreview()
    }
    return
  }

  const studioFontStyleBtn = e.target.closest('[data-studio-font-style]')
  if (studioFontStyleBtn) {
    const val = studioFontStyleBtn.dataset.studioFontStyle || 'editorial'
    if (['editorial', 'modern', 'hand'].includes(val)) {
      studioState.fontStyle = val
      main.querySelectorAll('[data-studio-font-style]').forEach((el) => {
        el.setAttribute('aria-pressed', el.dataset.studioFontStyle === val ? 'true' : 'false')
      })
      syncStudioPreview()
    }
    return
  }

  const guestWishCopyBtn = e.target.closest('[data-guest-wish-copy]')
  if (guestWishCopyBtn) {
    const card = guestWishCopyBtn.closest('.guest-wish-card')
    const input = card?.querySelector('[data-guest-wish-input]')
    const statusEl = card?.querySelector('[data-guest-wish-status]')
    const wishText = String(input?.value || '').trim()
    if (!wishText) {
      if (statusEl) statusEl.textContent = 'Hãy viết vài dòng lời chúc trước khi sao chép nhé.'
      input?.focus()
      return
    }
    const copyViaFallback = (text) => {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      let ok = false
      try { ok = document.execCommand('copy') } catch { ok = false }
      ta.remove()
      return ok
    }
    let copied = false
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(wishText)
        copied = true
      } else {
        copied = copyViaFallback(wishText)
      }
    } catch {
      copied = copyViaFallback(wishText)
    }
    if (statusEl) {
      statusEl.textContent = copied
        ? 'Đã sao chép lời chúc! Bạn có thể dán gửi qua Zalo hoặc Messenger.'
        : 'Không tự sao chép được — bạn hãy giữ chọn văn bản để copy nhé.'
    }
    return
  }

  if (e.target.closest('[data-studio-clear-unlock]')) {
    studioState.unlockAt = ''
    studioState.unlockHint = ''
    const unlockInput = main.querySelector('[data-studio-form] input[name="unlockAt"]')
    const hintInput = main.querySelector('[data-studio-form] input[name="unlockHint"]')
    if (unlockInput) unlockInput.value = ''
    if (hintInput) hintInput.value = ''
    e.target.closest('[data-studio-clear-unlock]')?.remove()
    syncStudioPreview()
    showStudioToast('Đã gỡ hẹn giờ mở niêm phong.', 'info', 2000)
    return
  }

  const studioAudioPreviewBtn = e.target.closest('[data-studio-audio-preview]')
  if (studioAudioPreviewBtn) {
    const url = String(studioState.audioUrl || '').trim()
    if (!url || !/^(https:\/\/|\.\/|preset:\/\/[a-z0-9-]+$)/i.test(url)) {
      showStudioToast('Hãy chọn 1 bản nhạc có sẵn hoặc nhập link https:// hợp lệ.', 'error')
      return
    }
    if (isPresetAudioUrl(url)) {
      if (bgAudioEl) bgAudioEl.pause()
      const activeId = getActivePresetTrackId()
      const targetId = url.replace(/^preset:\/\//i, '').toLowerCase()
      if (activeId === targetId) {
        stopPresetTrack()
        isAudioPlaying = false
        updateAudioQuickBtn()
        studioAudioPreviewBtn.textContent = 'Nghe thử nhạc'
        return
      }
      const vol = Math.max(0, Math.min(1, Number(getActivePrefs().audioVolume ?? 0.6)))
      playPresetTrack(url, { volume: vol })
        .then((ok) => {
          if (ok) {
            isAudioPlaying = true
            audioAutoplayBlocked = false
            updateAudioQuickBtn()
            studioAudioPreviewBtn.textContent = 'Dừng nghe thử'
            showStudioToast(`Đang phát thử: ${studioState.audioName.trim() || 'Nhạc nền'}`, 'success', 2600)
          } else {
            studioAudioPreviewBtn.textContent = 'Nghe thử nhạc'
            showStudioToast('Trình duyệt không hỗ trợ phát nhạc tổng hợp.', 'error')
          }
        })
        .catch(() => {
          studioAudioPreviewBtn.textContent = 'Nghe thử nhạc'
          showStudioToast('Không thể phát thử nhạc lúc này.', 'error')
        })
      return
    }
    stopPresetTrack()
    if (!bgAudioEl) return
    const currentSrc = bgAudioEl.getAttribute('src') || ''
    if (!bgAudioEl.paused && currentSrc === url) {
      bgAudioEl.pause()
      studioAudioPreviewBtn.textContent = 'Nghe thử nhạc'
      return
    }
    const safeAudioUrl = url && /^(https:\/\/|\.\/)/i.test(url) ? url : ''
    if (!safeAudioUrl) {
      studioAudioPreviewBtn.textContent = 'Nghe thử nhạc'
      showStudioToast('Chỉ hỗ trợ phát nhạc qua đường dẫn HTTPS hoặc tệp nội bộ hợp lệ.', 'error', 3600)
      return
    }
    if (currentSrc !== safeAudioUrl) {
      bgAudioEl.src = safeAudioUrl
    }
    bgAudioEl.loop = true
    bgAudioEl
      .play()
      .then(() => {
        isAudioPlaying = true
        audioAutoplayBlocked = false
        updateAudioQuickBtn()
        studioAudioPreviewBtn.textContent = 'Dừng nghe thử'
        showStudioToast(`Đang phát thử: ${studioState.audioName.trim() || 'Nhạc nền'}`, 'success', 2600)
      })
      .catch(() => {
        studioAudioPreviewBtn.textContent = 'Nghe thử nhạc'
        showStudioToast('Không phát được link nhạc này. Hãy kiểm tra URL trực tiếp .mp3/.m4a.', 'error', 3800)
      })
    return
  }

  if (e.target.closest('[data-enter-sample]')) {
    enterSampleMode()
    if (isTopMenuOpen) closeTopMenu()
    if (page === 'post' || page === 'edit' || page === 'circle') {
      history.pushState({}, '', '#work')
      changePage()
    } else {
      render(true)
    }
    return
  }
  if (e.target.closest('[data-exit-sample]')) {
    sampleMode = false
    syncSampleAlbumAtmosphere(null)
    current = 0
    document.body?.classList.remove('is-sample-preview')
    syncActiveDataset()
    refreshProjects()
    const targetHash = prevHashBeforeSample || '#work'
    prevHashBeforeSample = '#work'
    if (isTopMenuOpen) closeTopMenu()
    history.pushState({}, '', targetHash)
    changePage()
    return
  }

  // Top-corner Menu Drawer & Mobile Profile button open/close
  if (e.target.closest('[data-toggle-top-menu], [data-open-profile-menu]')) {
    if (isTopMenuOpen) closeTopMenu()
    else openTopMenu()
    return
  }
  if (e.target.closest('[data-open-timers]')) {
    openTopMenu('[aria-label="Đồng hồ mốc thời gian"]')
    return
  }
  if (e.target.closest('[data-close-top-menu]') || e.target.closest('[data-menu-backdrop]')) {
    closeTopMenu()
    return
  }

  const startTourBtn = e.target.closest('[data-start-tour]')
  if (startTourBtn) {
    const requested = startTourBtn.dataset.startTour || 'auto'
    const tourId =
      requested === 'post'
        ? 'post'
        : requested === 'home'
          ? 'home'
          : page === 'post' || page === 'edit'
            ? 'post'
            : 'home'
    const wasMenuOpen = isTopMenuOpen
    if (wasMenuOpen) closeTopMenu()
    setTimeout(() => {
      context.callFeature('tour', 'startTour', null, tourId)
    }, wasMenuOpen ? 220 : 0)
    return
  }

  // Smooth independent accordion toggle inside Menu drawer (keep other open sections expanded)
  const accBtn = e.target.closest('[data-menu-accordion]')
  if (accBtn && topMenuDrawer) {
    const key = accBtn.dataset.menuAccordion
    const isNowOpen = !openMenuSections.has(key)
    if (isNowOpen) openMenuSections.add(key)
    else openMenuSections.delete(key)
    const sec = accBtn.closest('[data-menu-acc]')
    if (sec) {
      sec.classList.toggle('is-open', isNowOpen)
      accBtn.setAttribute('aria-expanded', String(isNowOpen))
      const panel = sec.querySelector('.menu-acc-panel')
      if (panel) {
        if (isNowOpen) panel.removeAttribute('inert')
        else panel.setAttribute('inert', '')
      }
    }
    return
  }

  // Category section navigation inside Menu drawer
  const menuCatBtn = e.target.closest('[data-menu-cat]')
  if (menuCatBtn) {
    const cat = menuCatBtn.dataset.menuCat
    homeFilter = cat
    indexFilter = cat
    syncTopMenuUI()
    if (page === 'index') {
      main.querySelectorAll('[data-index-filter]').forEach((btn) =>
        btn.setAttribute('aria-pressed', btn.dataset.indexFilter === indexFilter),
      )
      const rows = main.querySelector('[data-index-rows]')
      if (rows) rows.innerHTML = renderIndexRows()
      moveTo(main.querySelector('.archive-tools') || main)
    } else if (page === 'work') {
      main.querySelectorAll('[data-filter]').forEach((btn) =>
        btn.setAttribute('aria-pressed', btn.dataset.filter === homeFilter),
      )
      const prints = main.querySelector('[data-prints]')
      if (prints) {
        prints.innerHTML = renderPrintsGrid(homeFilter)
        prints.querySelectorAll('[data-enter]').forEach((el) => entrances.observe(el))
      }
      moveTo(main.querySelector('#collection') || main)
    } else {
      history.pushState({ jump: 'collection' }, '', '#work')
      changePage()
    }
    return
  }

  // Chronological sort toggle inside Menu drawer
  const sortBtn = e.target.closest('[data-set-sort]')
  if (sortBtn) {
    const nextOrder = sortBtn.dataset.setSort === 'oldest' ? 'oldest' : 'newest'
    await saveMemberPrefPatch({ sortOrder: nextOrder })
    current = 0
    refreshProjects()
    if (page === 'work') {
      if (projects.length) select(0)
      const prints = main.querySelector('[data-prints]')
      if (prints) {
        prints.innerHTML = renderPrintsGrid(homeFilter)
        prints.querySelectorAll('[data-enter]').forEach((el) => entrances.observe(el))
      }
      main.querySelectorAll('[data-sort-order]').forEach((sel) => (sel.value = nextOrder))
    } else if (page === 'index') {
      const rows = main.querySelector('[data-index-rows]')
      if (rows) rows.innerHTML = renderIndexRows()
      main.querySelectorAll('[data-sort-order]').forEach((sel) => (sel.value = nextOrder))
    }
    syncTopMenuUI()
    return
  }

  // Clock face style selector
  const pickTimerStyleBtn = e.target.closest('[data-pick-timer-style]')
  if (pickTimerStyleBtn) {
    const styleId = pickTimerStyleBtn.dataset.pickTimerStyle
    if (TIMER_STYLES.some((s) => s.id === styleId)) {
      timerNotice = ''
      await saveMemberPrefPatch({ timerStyle: styleId })
      syncTopMenuUI()
    }
    return
  }

  // Milestone timer presets, edit, cancel, delete
  const presetBtn = e.target.closest('[data-timer-preset]')
  if (presetBtn) {
    const form = topMenuDrawer?.querySelector('[data-timer-form]')
    if (form) {
      editingTimerId = null
      timerNotice = ''
      if (presetBtn.dataset.timerPreset === 'love') {
        form.elements.namedItem('label').value = 'Ngày quen nhau'
        form.elements.namedItem('mode').value = 'up'
        form.elements.namedItem('targetAt').value = toLocalDatetimeInput(Date.now() - 100 * 86400000)
      } else {
        form.elements.namedItem('label').value = 'Còn mấy ngày gặp nhau'
        form.elements.namedItem('mode').value = 'down'
        form.elements.namedItem('targetAt').value = toLocalDatetimeInput(Date.now() + 5 * 86400000)
      }
      const st = form.querySelector('[data-timer-status]')
      if (st) st.textContent = 'Đã điền mẫu — hãy chỉnh lại ngày giờ rồi nhấn Thêm đồng hồ.'
      form.elements.namedItem('targetAt').focus()
    }
    return
  }

  const editTimerBtn = e.target.closest('[data-timer-edit]')
  if (editTimerBtn) {
    editingTimerId = editTimerBtn.dataset.timerEdit
    timerNotice = ''
    syncTopMenuUI()
    topMenuDrawer?.querySelector('[data-timer-form] input[name="label"]')?.focus({ preventScroll: true })
    return
  }

  if (e.target.closest('[data-timer-cancel-edit]')) {
    editingTimerId = null
    timerNotice = ''
    syncTopMenuUI()
    return
  }

  const delTimerBtn = e.target.closest('[data-timer-delete]')
  if (delTimerBtn) {
    const delId = delTimerBtn.dataset.timerDelete
    const nextTimers = getActivePrefs().timers.filter((t) => t.id !== delId)
    if (editingTimerId === delId) editingTimerId = null
    timerNotice = ''
    await saveMemberPrefPatch({ timers: nextTimers })
    syncTopMenuUI()
    return
  }

  // Theme selection (stored per member)
  const themePickBtn = e.target.closest('[data-pick-theme]')
  if (themePickBtn) {
    const chosen = themePickBtn.dataset.pickTheme
    themesMap = await MemoryStore.setMemberTheme(activeMemberId, chosen)
    setPageColors(getCurrentColorAlbum())
    syncTopMenuUI()
    return
  }

  // Background music play/pause & clear
  if (e.target.closest('[data-audio-toggle]')) {
    const recUrl = String(activeAudioRec?.url || '').trim()
    if (recUrl && isPresetAudioUrl(recUrl)) {
      if (getActivePresetTrackId()) {
        stopPresetTrack()
        isAudioPlaying = false
        updateAudioQuickBtn()
      } else {
        const vol = Math.max(0, Math.min(1, Number(getActivePrefs().audioVolume ?? 0.6)))
        playPresetTrack(recUrl, { volume: vol })
          .then((ok) => {
            audioAutoplayBlocked = !ok
            isAudioPlaying = Boolean(ok)
            updateAudioQuickBtn()
          })
          .catch(() => {
            audioAutoplayBlocked = true
            isAudioPlaying = false
            updateAudioQuickBtn()
          })
      }
      return
    }
    if (!bgAudioEl || (!bgAudioEl.src && !activeAudioRec)) return
    if (!bgAudioEl.src) syncAudioElement(false)
    if (bgAudioEl.paused) {
      bgAudioEl
        .play()
        .then(() => {
          audioAutoplayBlocked = false
          isAudioPlaying = true
          updateAudioQuickBtn()
        })
        .catch(() => {
          audioAutoplayBlocked = true
          isAudioPlaying = false
          updateAudioQuickBtn()
        })
    } else {
      bgAudioEl.pause()
    }
    return
  }

  if (e.target.closest('[data-audio-clear]')) {
    await MemoryStore.clearMemberAudio(activeMemberId)
    await saveMemberPrefPatch({ audioName: '' })
    activeAudioRec = null
    syncAudioElement(false)
    syncTopMenuUI()
    return
  }

  // Color scheme switcher (Tối / Sáng / Theo trình duyệt)
  const schemePickBtn = e.target.closest('[data-color-scheme-pick]')
  if (schemePickBtn) {
    const nextPref = schemePickBtn.dataset.colorSchemePick
    if (nextPref === 'dark' || nextPref === 'light' || nextPref === 'system') {
      applyColorScheme(nextPref)
      setPageColors(getCurrentColorAlbum())
      syncTopMenuUI()
    }
    return
  }

  // Toggle default homepage cover image (pic/anh1.jpg) on/off
  const toggleDefaultBgBtn = e.target.closest('[data-toggle-default-bg]')
  if (toggleDefaultBgBtn) {
    const nextHidden = !isDefaultBgHidden()
    setDefaultBgHidden(nextHidden)
    setPageColors(getCurrentColorAlbum())
    document.querySelectorAll('[data-toggle-default-bg]').forEach((btn) => {
      btn.textContent = nextHidden ? 'Hiện ảnh bìa mặc định' : 'Ẩn ảnh bìa (nền tối giản)'
    })
    syncTopMenuUI()
    return
  }

  // Custom background remove & quick pick from album covers (with smart default contrast palette)
  if (e.target.closest('[data-bg-clear]')) {
    await MemoryStore.clearMemberBg(activeMemberId)
    activeBgDataUrl = null
    await saveMemberPrefPatch({ customSurface: '', customColor: '' })
    setPageColors(getCurrentColorAlbum())
    syncTopMenuUI()
    return
  }

  const pickBgBtn = e.target.closest('[data-pick-bg-src]')
  if (pickBgBtn) {
    const src = pickBgBtn.dataset.pickBgSrc
    if (src) {
      await MemoryStore.setMemberBg(activeMemberId, src)
      activeBgDataUrl = src
      const overlay = getActivePrefs().bgOverlay ?? 0.48
      const suggested = await suggestPaletteForBackground(src, overlay)
      await saveMemberPrefPatch({
        customColor: suggested.color,
        customSurface: suggested.surface,
      })
      setPageColors(getCurrentColorAlbum())
      syncTopMenuUI()
    }
    return
  }

  // Ambient floating particle toggle & preset selection
  if (e.target.closest('[data-toggle-particles]')) {
    const nextEnabled = !getActivePrefs().particlesEnabled
    await saveMemberPrefPatch({ particlesEnabled: nextEnabled })
    syncAmbientParticles()
    syncTopMenuUI()
    return
  }

  const pickParticleBtn = e.target.closest('[data-pick-particle]')
  if (pickParticleBtn) {
    const chosen = pickParticleBtn.dataset.pickParticle
    if (getParticleTypes().some((p) => p.id === chosen)) {
      await saveMemberPrefPatch({ particlesEnabled: true, particleType: chosen })
      syncAmbientParticles()
      syncTopMenuUI()
    }
    return
  }

  // Reset custom appearance for active member
  if (e.target.closest('[data-reset-appearance]')) {
    themesMap = await MemoryStore.setMemberTheme(activeMemberId, 'poster')
    await saveMemberPrefPatch({
      customSurface: '',
      customColor: '',
      titleScale: 100,
      bgOverlay: 0.48,
      bgBlur: 0,
      particlesEnabled: false,
      particleType: 'petals',
      particleDensity: 45,
    })
    setPageColors(getCurrentColorAlbum())
    syncTopMenuUI()
    return
  }

  const b = e.target.closest('button')
  if (!b) return
  const d = b.dataset

  // Switch active member perspective (A / B / C / ...)
  if (d.switchMember) {
    const anchorMemberId = !b.closest('[data-top-menu-drawer]') ? d.switchMember : null
    const anchorTop = anchorMemberId ? b.getBoundingClientRect().top : null
    if (sampleMode) {
      sampleActiveMemberId = d.switchMember
      activeMemberId = d.switchMember
    } else {
      userActiveMemberId = d.switchMember
      activeMemberId = d.switchMember
      editingTimerId = null
      timerNotice = ''
      await MemoryStore.setActiveMemberId(activeMemberId)
      await loadMemberMedia(activeMemberId)
    }
    showHiddenPanel = false
    current = 0
    if (studioState.mode === 'edit') resetStudioCreate()
    refreshProjects()
    const kickedFromCase =
      page === 'case' && !projects.some((a) => a.id === location.hash.slice(6))
    renderMilestoneBar()
    render(true, !kickedFromCase)
    if (anchorMemberId && anchorTop !== null && !kickedFromCase) {
      const nextBtn = main.querySelector(`[data-switch-member="${anchorMemberId.replace(/"/g, '\\"')}"]`)
      if (nextBtn) {
        const delta = nextBtn.getBoundingClientRect().top - anchorTop
        if (Math.abs(delta) > 1) {
          window.scrollTo({ top: Math.max(0, window.scrollY + delta), behavior: 'instant' })
        }
      }
    }
    return
  }

  if ('toggleHiddenPanel' in d) {
    if (b.closest('[data-top-menu-drawer]')) {
      closeTopMenu()
      showHiddenPanel = true
      history.pushState({ jump: 'shared-visibility' }, '', '#circle')
      changePage()
      return
    }
    showHiddenPanel = !showHiddenPanel
    render(true, true)
    return
  }

  // Per-viewer hide / show toggle
  if (d.toggleHide) {
    if (sampleMode) return
    const willHide = d.hideNext !== 'show'
    hiddenMap = await MemoryStore.setAlbumHiddenForMember(activeMemberId, d.toggleHide, willHide)
    refreshProjects()
    const kickedFromCase = page === 'case' && willHide && !projects.some((a) => a.id === d.toggleHide)
    render(true, !kickedFromCase)
    return
  }

  // Circle main tab & scope tab switchers
  if (d.circleTab && ['friends', 'mine', 'shared'].includes(d.circleTab)) {
    circleTab = d.circleTab
    render(true, true)
    return
  }
  if (d.circleScope && SHARED_SCOPES.includes(d.circleScope)) {
    circleScope = d.circleScope
    render(true, true)
    return
  }
  if ('exitGuestPreview' in d) {
    pendingGuestDraftPublish = false
    exitOwnerGuestPreview()
    return
  }
  if ('draftSaveQr' in d) {
    pendingGuestDraftPublish = true
    const msg = 'Đăng ký hoặc đăng nhập để lưu trang kỷ niệm này lên Cloud và nhận mã QR chia sẻ. Toàn bộ ảnh, chữ và hiệu ứng của bạn sẽ được tự động giữ nguyên.'
    context.getFeature('auth')?.openAuthModal?.('register', { status: msg })
    return
  }

  // Scoped link request / accept / remove
  if (d.requestLink) {
    if (sampleMode) return
    const scope = SHARED_SCOPES.includes(d.scope) ? d.scope : circleScope
    userMemberLinks = await MemoryStore.requestLink(scope, activeMemberId, d.requestLink)
    memberLinks = userMemberLinks
    refreshProjects()
    render(true, true)
    return
  }
  if (d.acceptLink) {
    if (sampleMode) return
    userMemberLinks = await MemoryStore.acceptLink(d.acceptLink)
    memberLinks = userMemberLinks
    refreshProjects()
    render(true, true)
    return
  }
  if (d.removeLink) {
    if (sampleMode) return
    userMemberLinks = await MemoryStore.removeLink(d.removeLink)
    memberLinks = userMemberLinks
    refreshProjects()
    render(true, true)
    return
  }

  if (d.dir) select(current + Number(d.dir), Number(d.dir))
  if (d.pos !== undefined && +d.pos !== current) select(+d.pos, +d.pos - current)
  if (b.matches('.zoom')) {
    const idx = photos.indexOf(b)
    if (!openTikTokViewer(idx)) showPhoto(idx)
  }
  if ('openTiktok' in d) {
    const tiktokView = getTikTokView()
    tiktokView?.setPreferredMode?.('tiktok')
    openTikTokViewer(position, { force: true })
    return
  }
  if ('openTiktokFeed' in d) {
    openTikTokViewer(0, { force: true })
    return
  }
  if (d.openTiktokAlbum) {
    openTikTokViewer(0, { force: true, albumId: d.openTiktokAlbum })
    return
  }
  if (d.setViewMode === 'classic') {
    const tiktokView = getTikTokView()
    tiktokView?.setPreferredMode?.('classic')
    if (page === 'work') moveTo(main.querySelector('[data-prints]'))
    else if (page === 'case') moveTo(chapters[0] || main.querySelector('.study'))
    return
  }
  if (d.photo) showPhoto(position + Number(d.photo))
  if ('close' in d) viewer.close()
  if ('top' in d) {
    moveTo(document.querySelector('header'))
    document.querySelector('.brand')?.focus({ preventScroll: true })
  }
  if ('chapter' in d) moveTo(chapters[d.chapter])
  if ('turn' in d) {
    turnSign()
    if (b.closest('.stack')) {
      main.querySelector('.stack button:not([inert])')?.focus({ preventScroll: true })
    }
  }
  if ('more' in d) moveTo(main.querySelector('.start'))

  // Pin / unpin album as cover story for its category
  if (d.pinFeatured) {
    if (sampleMode || context.state?.guestView?.enabled || ownerPreviewAlbum) return
    const targetId = d.pinFeatured
    const target = userAlbums.find((a) => a.id === targetId)
    if (!target || !isOwnedByCurrentMember(target)) return
    const cat = ['solo', 'couple', 'family', 'friends', 'pets'].includes(target.category)
      ? target.category
      : ''
    if (!cat) return
    const nextMap = { ...getFeaturedAlbumMap() }
    const willPin = nextMap[cat] !== targetId
    if (willPin) nextMap[cat] = targetId
    else delete nextMap[cat]
    await saveMemberPrefPatch({ featuredAlbumByCategory: nextMap })
    refreshProjects()
    if (page === 'work') current = 0
    render(true, true)
    setSyncStatus(
      willPin
        ? `Đã ghim "${target.title}" lên trang bìa ngăn ${CATEGORY_MAP[cat] || cat}`
        : `Đã bỏ ghim "${target.title}" khỏi trang bìa`,
      2600,
    )
    return
  }

  // Home filter
  if (d.filter) {
    homeFilter = d.filter
    main.querySelectorAll('[data-filter]').forEach((btn) =>
      btn.setAttribute('aria-pressed', btn.dataset.filter === homeFilter),
    )
    const prints = main.querySelector('[data-prints]')
    if (prints) {
      prints.innerHTML = renderPrintsGrid(homeFilter)
      prints.querySelectorAll('[data-enter]').forEach((el) => entrances.observe(el))
    }
    const snapLink = main.querySelector('[data-hero-snapshot]')
    const snapImg = snapLink?.querySelector('img') || main.querySelector('.snapshot img')
    const snapAlbum = getFeaturedAlbumForFilter(projects, homeFilter)
    if (snapLink) {
      snapLink.setAttribute('href', snapAlbum?.id ? `#case/${snapAlbum.id}` : '#post')
      snapLink.setAttribute(
        'aria-label',
        snapAlbum?.title ? `Mở album ${snapAlbum.title}` : 'Tạo kỷ niệm mới',
      )
    }
    if (snapImg && snapAlbum?.cover) {
      snapImg.src = snapAlbum.cover
      snapImg.alt = snapAlbum.title || 'Khoảnh khắc kỷ niệm của bạn.'
    }
  }

  // Archive filter
  if (d.indexFilter) {
    indexFilter = d.indexFilter
    main.querySelectorAll('[data-index-filter]').forEach((btn) =>
      btn.setAttribute('aria-pressed', btn.dataset.indexFilter === indexFilter),
    )
    const rows = main.querySelector('[data-index-rows]')
    if (rows) rows.innerHTML = renderIndexRows()
  }

  // About quotes
  if ('quote' in d) {
    const activeVoices = sampleMode
      ? testimonials
      : guestbookNotes
          .filter((n) => n && String(n.message || '').trim())
          .map((n) => [
            `“${String(n.message).trim()}”`,
            `${n.sender || 'Ẩn danh'}${n.relation ? ` / ${n.relation}` : ''}`,
          ])
    if (activeVoices.length) {
      quote = (quote + Number(d.quote) + activeVoices.length) % activeVoices.length
      const block = main.querySelector('.voices blockquote')
      if (block) block.textContent = activeVoices[quote][0]
      const source = main.querySelector('.voices .source')
      if (source) source.textContent = activeVoices[quote][1]
      const label = main.querySelector('.voices .turns span')
      if (label) label.textContent = `${num(quote + 1)} / ${num(activeVoices.length)}`
    }
  }

  // Stamp cycle
  if ('stamp' in d) {
    sign = (sign + 1) % stamps.length
    b.innerHTML = `<img src="${stampSvgData(stamps[sign][0])}" alt="${stamps[sign][1]}" />`
    b.setAttribute('aria-label', `${stamps[sign][1]}. Nhấn để đổi tem`)
  }

  // Delete guestbook note
  if (d.delNote) {
    if (sampleMode) return
    await MemoryStore.deleteNote(d.delNote)
    userGuestbookNotes = await MemoryStore.getGuestbook()
    syncActiveDataset()
    const gridEl = main.querySelector('[data-notes-grid]')
    if (gridEl) gridEl.innerHTML = renderGuestbookCards(guestbookNotes)
    const headEl = main.querySelector('.saved-notes-head h2')
    if (headEl) headEl.textContent = `Những dòng đã lưu (${num(guestbookNotes.length)})`
  }

  // Album delete confirmation
  if (d.askDelete) {
    const bar = main.querySelector('[data-delete-confirm]')
    const trigger = main.querySelector('[data-ask-delete]')
    if (bar) {
      const willOpen = bar.dataset.open !== 'true'
      bar.dataset.open = willOpen ? 'true' : 'false'
      bar.setAttribute('aria-hidden', willOpen ? 'false' : 'true')
      bar.inert = !willOpen
      if (trigger) trigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false')
    }
  }
  if ('cancelDelete' in d) {
    const bar = main.querySelector('[data-delete-confirm]')
    const trigger = main.querySelector('[data-ask-delete]')
    if (bar) {
      bar.dataset.open = 'false'
      bar.setAttribute('aria-hidden', 'true')
      bar.inert = true
      if (trigger) trigger.setAttribute('aria-expanded', 'false')
    }
  }
  if (d.confirmDelete) {
    if (sampleMode) return
    await MemoryStore.deleteAlbum(d.confirmDelete)
    userAlbums = await hydrateLoadedAlbums(await MemoryStore.getAllAlbums())
    syncActiveDataset()
    refreshProjects()
    current = 0
    history.pushState({}, '', '#work')
    changePage()
  }

  // Remove photo from owner album
  if (d.removePhoto !== undefined && d.albumId) {
    if (sampleMode) return
    try {
      await MemoryStore.removePhotoFromAlbum(d.albumId, Number(d.removePhoto))
      userAlbums = await hydrateLoadedAlbums(await MemoryStore.getAllAlbums())
      syncActiveDataset()
      refreshProjects()
      render(true, true)
    } catch (err) {
      console.error(err)
    }
  }

  // Film frame lab
  if (d.film || d.frame) context.callFeature('proofs', 'updateFrameLab', null, b)

  // Studio controls
  if (d.studioMode) {
    studioState.mode = d.studioMode
    const myOwned = allAlbums.filter((a) => isOwnedByCurrentMember(a))
    studioState.targetAlbumId = myOwned[0]?.id || ''
    studioState.status = ''
    render(true, true)
  }
  if (d.studioCat) {
    const advEl = main.querySelector('[data-studio-advanced]')
    if (advEl) studioState.advancedOpen = advEl.open
    studioState.category = d.studioCat
    if (studioState.category === 'solo') {
      studioState.shareMode = 'private'
      studioState.allowedMembers = []
      studioState.allowPhotoReuse = false
    } else if (studioState.shareMode === 'private' && studioState.mode === 'create') {
      studioState.shareMode = 'linked'
      studioState.allowPhotoReuse = true
    }
    render(true, true)
    return
  }
  if (d.studioShare) {
    const advEl = main.querySelector('[data-studio-advanced]')
    if (advEl) studioState.advancedOpen = advEl.open
    studioState.shareMode = d.studioShare
    render(true, true)
  }
  if ('toggleSharedPicker' in d) {
    studioState.showSharedPicker = !studioState.showSharedPicker
    syncSharedPicker()
  }
  if ('addVideoUrl' in d) {
    const inputEl = main.querySelector('[data-video-url-input]')
    if (inputEl) {
      const ok = addExternalVideoUrl(inputEl.value)
      if (ok) inputEl.value = ''
    }
    return
  }
  if (d.playEmbed) {
    const embedSrc = buildYouTubeEmbedUrl(d.playEmbed, { autoplay: true })
    if (!embedSrc) return
    const holder = b.closest('[data-embed-box]')
    if (!holder) return
    if (isAudioPlaying || bgAudioEl && !bgAudioEl.paused) {
      stopPresetTrack()
      if (bgAudioEl) bgAudioEl.pause()
      isAudioPlaying = false
      updateAudioQuickBtn()
    }
    const iframe = document.createElement('iframe')
    iframe.src = embedSrc
    iframe.title = b.dataset.embedTitle || 'Video YouTube'
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
    iframe.allowFullscreen = true
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin')
    iframe.loading = 'eager'
    holder.innerHTML = ''
    holder.classList.add('is-playing')
    holder.appendChild(iframe)
    return
  }
  if (d.pickShared !== undefined) {
    const list = getReusableSharedPhotos()
    const picked = list[Number(d.pickShared)]
    if (picked) {
      studioState.photos.push({
        type: 'image',
        src: picked.src,
        caption: picked.caption,
        alt: picked.caption,
        credit: `${picked.ownerName}`,
      })
      studioState.status = `Đã thêm ảnh dùng chung từ ${picked.ownerName}.`
      syncStudioUploadList()
      const statusEl = main.querySelector('[data-studio-status]')
      if (statusEl) statusEl.textContent = studioState.status
    }
  }
  if (d.movePhoto !== undefined) {
    const fromIdx = Number(d.photoIdx)
    const toIdx = fromIdx + Number(d.movePhoto)
    if (Number.isInteger(fromIdx) && Number.isInteger(toIdx) && fromIdx >= 0 && toIdx >= 0 && fromIdx < studioState.photos.length && toIdx < studioState.photos.length) {
      const coverItem = studioState.photos[studioState.coverIndex]
      const [moved] = studioState.photos.splice(fromIdx, 1)
      studioState.photos.splice(toIdx, 0, moved)
      const nextCover = studioState.photos.indexOf(coverItem)
      if (nextCover >= 0) studioState.coverIndex = nextCover
      syncStudioUploadList()
    }
    return
  }
  if (d.setCover !== undefined) {
    studioState.coverIndex = Number(d.setCover)
    syncStudioUploadList()
  }
  if (d.delUpload !== undefined) {
    const idx = Number(d.delUpload)
    const [removed] = studioState.photos.splice(idx, 1)
    if (removed?.isLocalDraft && typeof removed.previewSrc === 'string' && removed.previewSrc.startsWith('blob:')) {
      try { URL.revokeObjectURL(removed.previewSrc) } catch { /* ignore */ }
    }
    if (removed?.isLocalDraft && typeof removed.posterPreview === 'string' && removed.posterPreview.startsWith('blob:')) {
      try { URL.revokeObjectURL(removed.posterPreview) } catch { /* ignore */ }
    }
    if (studioState.coverIndex >= studioState.photos.length) {
      studioState.coverIndex = Math.max(0, studioState.photos.length - 1)
    }
    syncStudioUploadList()
  }

  // Backup export & restore seeds
  if ('exportBackup' in d) {
    const status = topMenuDrawer?.querySelector('[data-backup-status]') || document.querySelector('[data-backup-status]')
    try {
      const json = await MemoryStore.exportBackup()
      const blob = new Blob([json], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `so-ky-niem-backup-${new Date().toISOString().slice(0, 10)}.json`
      a.rel = 'noopener'
      a.style.display = 'none'
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1500)
      if (status) status.textContent = 'Đã tải xuống tệp sao lưu JSON thành công.'
    } catch (err) {
      if (status) status.textContent = err.message || 'Không thể tạo bản sao lưu.'
    }
  }
  if ('restoreSeeds' in d) {
    enterSampleMode()
    const status = topMenuDrawer?.querySelector('[data-backup-status]') || document.querySelector('[data-backup-status]')
    if (status) status.textContent = 'Đang mở chế độ xem Trang Mẫu (chỉ đọc).'
    history.pushState({}, '', '#work')
    changePage()
  }
})

// Live input handlers
main.addEventListener('input', (e) => {
  if (e.target.matches('[data-pad]')) context.callFeature('proofs', 'updateFrameLab', null, e.target)

  if (e.target.matches('[data-index-search]')) {
    indexQuery = e.target.value
    const rows = main.querySelector('[data-index-rows]')
    if (rows) rows.innerHTML = renderIndexRows()
  }

  if (e.target.matches('[data-studio-form] input, [data-studio-form] textarea')) {
    const name = e.target.name
    if (name === 'bgOverlay' || name === 'bgBlur') {
      const maxVal = name === 'bgOverlay' ? 85 : 16
      const num = Math.max(0, Math.min(maxVal, Math.round(Number(e.target.value) || 0)))
      studioState[name] = num
      const outEl = main.querySelector(`[data-studio-range-val="${name}"]`)
      if (outEl) outEl.textContent = name === 'bgOverlay' ? `${num}%` : `${num}px`
      syncStudioPreview()
      return
    }
    if (name && name in studioState) {
      studioState[name] = e.target.value
      syncStudioPreview()
      syncFloatingSubmit()
    }
  }

  if (e.target.matches('[data-photo-cap]')) {
    const idx = Number(e.target.dataset.photoCap)
    if (studioState.photos[idx]) {
      studioState.photos[idx].caption = e.target.value
      studioState.photos[idx].alt = e.target.value
    }
  }
})

// Change handlers (file uploads + inline sharing permissions)
main.addEventListener('change', async (e) => {
  if (e.target.matches('[data-sort-order]')) {
    const nextOrder = e.target.value === 'oldest' ? 'oldest' : 'newest'
    await saveMemberPrefPatch({ sortOrder: nextOrder })
    current = 0
    refreshProjects()
    if (page === 'work') {
      if (projects.length) select(0)
      const prints = main.querySelector('[data-prints]')
      if (prints) {
        prints.innerHTML = renderPrintsGrid(homeFilter)
        prints.querySelectorAll('[data-enter]').forEach((el) => entrances.observe(el))
      }
    } else if (page === 'index') {
      const rows = main.querySelector('[data-index-rows]')
      if (rows) rows.innerHTML = renderIndexRows()
    }
    syncTopMenuUI()
    return
  }

  if (e.target.matches('[data-studio-files]')) {
    await handleStudioFiles(e.target.files)
    e.target.value = ''
    return
  }

  if (e.target.matches('[data-studio-allow]')) {
    const id = e.target.dataset.studioAllow
    const set = new Set(studioState.allowedMembers)
    if (e.target.checked) set.add(id)
    else set.delete(id)
    studioState.allowedMembers = [...set]
    return
  }

  if (e.target.matches('[data-studio-reuse]')) {
    studioState.allowPhotoReuse = e.target.checked
    return
  }

  // Quick share mode updates inside #circle
  if (e.target.matches('[data-quick-share]')) {
    if (sampleMode) return
    const albumId = e.target.dataset.quickShare
    const target = userAlbums.find((a) => a.id === albumId)
    if (target && isOwnedByCurrentMember(target) && target.category !== 'solo') {
      const nextMode = e.target.value
      const linkedInScope = getScopeMembersLinked(target.category, activeMemberId)
      const allowed =
        nextMode === 'selected' && (!target.allowedMembers || !target.allowedMembers.length)
          ? linkedInScope.slice(0, 1).map((m) => m.id)
          : target.allowedMembers || []
      await MemoryStore.saveAlbum({ ...target, shareMode: nextMode, allowedMembers: allowed })
      userAlbums = await hydrateLoadedAlbums(await MemoryStore.getAllAlbums())
      syncActiveDataset()
      refreshProjects()
      render(true, true)
    }
    return
  }

  if (e.target.matches('[data-quick-reuse]')) {
    if (sampleMode) return
    const albumId = e.target.dataset.quickReuse
    const target = userAlbums.find((a) => a.id === albumId)
    if (target && isOwnedByCurrentMember(target)) {
      await MemoryStore.saveAlbum({ ...target, allowPhotoReuse: e.target.checked })
      userAlbums = await hydrateLoadedAlbums(await MemoryStore.getAllAlbums())
      syncActiveDataset()
      refreshProjects()
    }
    return
  }

  if (e.target.matches('[data-quick-allow]')) {
    if (sampleMode) return
    const albumId = e.target.dataset.quickAllow
    const memberId = e.target.value
    const target = userAlbums.find((a) => a.id === albumId)
    if (target && isOwnedByCurrentMember(target)) {
      const set = new Set(Array.isArray(target.allowedMembers) ? target.allowedMembers : [])
      if (e.target.checked) set.add(memberId)
      else set.delete(memberId)
      await MemoryStore.saveAlbum({ ...target, allowedMembers: [...set] })
      userAlbums = await hydrateLoadedAlbums(await MemoryStore.getAllAlbums())
      syncActiveDataset()
      refreshProjects()
    }
    return
  }

  if (e.target.matches('[data-add-to-album]')) {
    if (sampleMode) return
    const albumId = e.target.dataset.addToAlbum
    const target = userAlbums.find((a) => a.id === albumId)
    if (!target || !isOwnedByCurrentMember(target)) {
      e.target.value = ''
      return
    }
    const files = [...(e.target.files || [])].filter((f) => {
      const mime = String(f.type || '').toLowerCase()
      const name = String(f.name || '').toLowerCase()
      return (
        mime.startsWith('image/') ||
        ['video/mp4', 'video/webm', 'video/quicktime'].includes(mime) ||
        /\.(mp4|m4v|webm|mov)$/.test(name)
      )
    })
    if (!files.length) return
    const isEncrypted =
      target.category === 'solo' || target.mediaVisibility === 'encrypted'
    const allowedUids = Array.isArray(target.allowedUids) ? target.allowedUids : []
    const newPhotos = []
    let uploadFailed = ''
    for (const file of files) {
      try {
        const mime = String(file.type || '').toLowerCase()
        const name = String(file.name || '').toLowerCase()
        const isVid = mime.startsWith('video/') || /\.(mp4|m4v|webm|mov)$/.test(name)
        const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()
        if (isVid) {
          if (file.size > 25 * 1024 * 1024) {
            uploadFailed = 'Video vượt quá 25 MB.'
            continue
          }
          const videoMime = mime.startsWith('video/')
            ? mime
            : name.endsWith('.webm')
              ? 'video/webm'
              : name.endsWith('.mov')
                ? 'video/quicktime'
                : 'video/mp4'
          const posterFile = await captureVideoPoster(file).catch(() => null)
          const mediaRecord = await MemoryStore.uploadMedia(file, {
            visibility: isEncrypted ? 'encrypted' : 'public',
            mimeType: videoMime,
            skipSanitize: true,
            allowedUids: isEncrypted ? allowedUids : [],
          })
          const permanentUrl =
            mediaRecord && !mediaRecord.isEncrypted && mediaRecord.provider === 'r2'
              ? mediaRecord.url || ''
              : ''
          let posterUrl = ''
          if (posterFile) {
            try {
              const pRec = await MemoryStore.uploadMedia(posterFile, {
                visibility: isEncrypted ? 'encrypted' : 'public',
                mimeType: posterFile.type || 'image/webp',
                skipSanitize: true,
                allowedUids: isEncrypted ? allowedUids : [],
              })
              if (pRec && !pRec.isEncrypted && pRec.provider === 'r2') {
                posterUrl = pRec.url || ''
              }
            } catch {
              // ignore poster upload failure
            }
          }
          newPhotos.push({
            type: 'video',
            src: permanentUrl,
            remoteSrc: permanentUrl,
            ...(posterUrl ? { poster: posterUrl } : {}),
            media: mediaRecord,
            caption: baseName || 'Video mới',
            alt: baseName || 'Video kỷ niệm',
          })
          continue
        }
        const mediaRecord = await MemoryStore.uploadMedia(file, {
          visibility: isEncrypted ? 'encrypted' : 'public',
          mimeType: file.type || 'image/webp',
          maxDim: 1440,
          quality: 0.84,
          allowedUids: isEncrypted ? allowedUids : [],
        })
        const permanentUrl =
          mediaRecord && !mediaRecord.isEncrypted && mediaRecord.provider === 'r2'
            ? mediaRecord.url || ''
            : ''
        newPhotos.push({
          type: 'image',
          src: permanentUrl,
          remoteSrc: permanentUrl,
          media: mediaRecord,
          caption: baseName || 'Khoảnh khắc mới',
          alt: baseName || 'Ảnh kỷ niệm',
        })
      } catch (err) {
        console.error(err)
        uploadFailed = err?.message || 'Không tải được tệp lên kho lưu trữ Cloud.'
      }
    }
    if (newPhotos.length) {
      if (uploadFailed) {
        console.warn('Tải ảnh nhanh chưa hoàn tất lên Cloud:', uploadFailed)
      }
      quickUploadWarning = ''
      setSyncStatus('Đang đồng bộ…')
      const added = await MemoryStore.addPhotosToAlbum(albumId, newPhotos)
      userAlbums = await hydrateLoadedAlbums(await MemoryStore.getAllAlbums())
      syncActiveDataset()
      refreshProjects()
      setSyncStatus(added?.cloudError ? 'Đã lưu tạm' : 'Đã lưu', 2500)
      render(true, true)
    } else if (uploadFailed) {
      console.warn('Chưa tải được ảnh lên Cloud:', uploadFailed)
      quickUploadWarning = ''
      setSyncStatus('Chưa tải được ảnh — sẽ tự thử lại khi có mạng', 3500)
      render(true, true)
    }
    e.target.value = ''
    return
  }

})

// Top-corner Menu Drawer live inputs (ranges & color pickers)
document.addEventListener('input', (e) => {
  if (!e.target.closest('[data-top-menu-drawer]')) return

  if (e.target.matches('[data-pref-range]')) {
    const key = e.target.dataset.prefRange
    const raw = Number(e.target.value)
    const valEl = topMenuDrawer?.querySelector(`[data-pref-val="${key}"]`)
    if (key === 'audioVolume') {
      const vol = Math.max(0, Math.min(1, raw / 100))
      if (valEl) valEl.textContent = `${Math.round(vol * 100)}%`
      if (bgAudioEl) bgAudioEl.volume = vol
      setPresetTrackVolume(vol)
      saveMemberPrefPatch({ audioVolume: vol })
    } else if (key === 'bgOverlay') {
      const alpha = Math.max(0, Math.min(0.85, raw / 100))
      if (valEl) valEl.textContent = `${Math.round(alpha * 100)}%`
      saveMemberPrefPatch({ bgOverlay: alpha })
      applyCustomAppearance(getActivePrefs(), activeBgDataUrl, true)
    } else if (key === 'bgBlur') {
      const blur = Math.max(0, Math.min(16, raw))
      if (valEl) valEl.textContent = `${blur}px`
      saveMemberPrefPatch({ bgBlur: blur })
      applyCustomAppearance(getActivePrefs(), activeBgDataUrl, true)
    } else if (key === 'titleScale') {
      const scale = Math.max(85, Math.min(115, raw))
      if (valEl) valEl.textContent = `${scale}%`
      saveMemberPrefPatch({ titleScale: scale })
      applyCustomAppearance(getActivePrefs(), activeBgDataUrl, true)
    } else if (key === 'particleDensity') {
      const density = Math.max(15, Math.min(100, Math.round(raw)))
      if (valEl) valEl.textContent = `${density}%`
      saveMemberPrefPatch({ particleDensity: density })
      syncAmbientParticles()
    }
    return
  }

  if (e.target.matches('[data-pref-color]')) {
    const key = e.target.dataset.prefColor
    if (key === 'customSurface' || key === 'customColor') {
      saveMemberPrefPatch({ [key]: e.target.value })
      setPageColors(getCurrentColorAlbum())
    }
  }
})

// Top-corner Menu Drawer form submits (milestone timer create/update)
document.addEventListener('submit', async (e) => {
  if (!e.target.matches('[data-timer-form]')) return
  e.preventDefault()
  const form = e.target
  const status = form.querySelector('[data-timer-status]')
  const data = new FormData(form)
  const label = String(data.get('label') || '').trim().slice(0, 50)
  const mode = data.get('mode') === 'up' ? 'up' : 'down'
  const targetAt = String(data.get('targetAt') || '').trim()
  if (!label) {
    if (status) status.textContent = 'Vui lòng nhập tên mốc thời gian.'
    return
  }
  if (!targetAt || Number.isNaN(new Date(targetAt).getTime())) {
    if (status) status.textContent = 'Vui lòng chọn ngày giờ hợp lệ.'
    return
  }
  const currentTimers = [...getActivePrefs().timers]
  if (editingTimerId) {
    const idx = currentTimers.findIndex((t) => t.id === editingTimerId)
    if (idx >= 0) {
      currentTimers[idx] = { ...currentTimers[idx], label, mode, targetAt }
    }
    editingTimerId = null
    timerNotice = ''
  } else {
    const activeCount = currentTimers.filter((t) => t && t.enabled !== false).length
    const autoEnable = activeCount < MAX_VISIBLE_TIMERS
    currentTimers.push({
      id: 'tmr-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
      label,
      mode,
      targetAt,
      enabled: autoEnable,
    })
    timerNotice = autoEnable
      ? ''
      : 'Đã thêm vào Menu — nhấn "Chọn hiện" nếu muốn hiển thị mốc này ra ngoài.'
  }
  await saveMemberPrefPatch({ timers: currentTimers, timersVisible: true })
  syncTopMenuUI()
})

// Top-corner Menu Drawer uploads & checkboxes
document.addEventListener('change', async (e) => {
  if (!e.target.closest('[data-top-menu-drawer]')) return

  if (e.target.matches('[data-import-backup]')) {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      await MemoryStore.importBackup(text)
      userAlbums = await hydrateLoadedAlbums(await MemoryStore.getAllAlbums())
      members = await MemoryStore.getMembers()
      memberLinks = await MemoryStore.getLinks()
      hiddenMap = await MemoryStore.getHiddenMap()
      themesMap = await MemoryStore.getThemesMap()
      memberPrefsMap = await MemoryStore.getMemberPrefsMap()
      userGuestbookNotes = await MemoryStore.getGuestbook()
      sampleMode = false
      syncActiveDataset()
      await loadMemberMedia(activeMemberId)
      refreshProjects()
      setPageColors(getCurrentColorAlbum())
      syncTopMenuUI()
      const nextStatus = topMenuDrawer?.querySelector('[data-backup-status]') || document.querySelector('[data-backup-status]')
      if (nextStatus) nextStatus.textContent = 'Khôi phục bản sao lưu thành công!'
    } catch (err) {
      const errStatus = topMenuDrawer?.querySelector('[data-backup-status]') || document.querySelector('[data-backup-status]')
      if (errStatus) errStatus.textContent = err.message || 'Tệp sao lưu không hợp lệ.'
    }
    e.target.value = ''
    return
  }

  if (e.target.matches('[data-timers-visible-toggle]')) {
    await saveMemberPrefPatch({ timersVisible: e.target.checked })
    renderMilestoneBar()
    return
  }

  if (e.target.matches('[data-timer-toggle]')) {
    const id = e.target.dataset.timerToggle
    const wantOn = e.target.checked
    const currentTimers = getActivePrefs().timers
    timerNotice = ''
    const nextTimers = currentTimers.map((t) => {
      if (t.id === id) return { ...t, enabled: wantOn }
      return wantOn ? { ...t, enabled: false } : t
    })
    await saveMemberPrefPatch({ timers: nextTimers })
    syncTopMenuUI()
    return
  }

  if (e.target.matches('[data-audio-upload]')) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const rec = {
        name: file.name,
        type: file.type || 'audio/mpeg',
        blob: file,
      }
      await MemoryStore.setMemberAudio(activeMemberId, rec)
      await saveMemberPrefPatch({ audioName: file.name })
      activeAudioRec = rec
      syncAudioElement(true)
      syncTopMenuUI()
    } catch (err) {
      console.error('Lỗi lưu nhạc nền:', err)
    }
    return
  }

  if (e.target.matches('[data-audio-loop]')) {
    const loop = e.target.checked
    if (bgAudioEl) bgAudioEl.loop = loop
    await saveMemberPrefPatch({ audioLoop: loop })
    return
  }

  if (e.target.matches('[data-bg-upload]')) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const { src } = await MemoryStore.compressImage(file, 1600, 0.82)
      await MemoryStore.setMemberBg(activeMemberId, src)
      activeBgDataUrl = src
      const overlay = getActivePrefs().bgOverlay ?? 0.48
      const suggested = await suggestPaletteForBackground(src, overlay)
      await saveMemberPrefPatch({
        customColor: suggested.color,
        customSurface: suggested.surface,
      })
      setPageColors(getCurrentColorAlbum())
      syncTopMenuUI()
    } catch (err) {
      console.error('Lỗi tải ảnh nền:', err)
    }
  }
})

// Drag & Drop for Studio (both file upload dropzone & photo reorder cards)
main.addEventListener('dragstart', (e) => {
  const card = e.target.closest('.upload-item[data-photo-idx]')
  if (!card) return
  draggingPhotoIdx = Number(card.dataset.photoIdx)
  card.classList.add('is-dragging')
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(draggingPhotoIdx))
  }
})
main.addEventListener('dragend', () => {
  draggingPhotoIdx = null
  main.querySelectorAll('.upload-item.is-dragging, .upload-item.is-drag-over').forEach((el) => {
    el.classList.remove('is-dragging', 'is-drag-over')
  })
})
main.addEventListener('dragover', (e) => {
  const card = draggingPhotoIdx !== null ? e.target.closest('.upload-item[data-photo-idx]') : null
  if (card) {
    e.preventDefault()
    main.querySelectorAll('.upload-item.is-drag-over').forEach((el) => el.classList.remove('is-drag-over'))
    if (Number(card.dataset.photoIdx) !== draggingPhotoIdx) {
      card.classList.add('is-drag-over')
    }
    return
  }
  const zone = e.target.closest('[data-dropzone]')
  if (zone) {
    e.preventDefault()
    zone.classList.add('dragover')
  }
})
main.addEventListener('dragleave', (e) => {
  const card = e.target.closest('.upload-item[data-photo-idx]')
  if (card) card.classList.remove('is-drag-over')
  const zone = e.target.closest('[data-dropzone]')
  if (zone) zone.classList.remove('dragover')
})
main.addEventListener('drop', async (e) => {
  if (draggingPhotoIdx !== null) {
    const card = e.target.closest('.upload-item[data-photo-idx]')
    if (card) {
      e.preventDefault()
      const fromIdx = draggingPhotoIdx
      const toIdx = Number(card.dataset.photoIdx)
      draggingPhotoIdx = null
      if (Number.isInteger(fromIdx) && Number.isInteger(toIdx) && fromIdx !== toIdx && fromIdx >= 0 && toIdx >= 0 && fromIdx < studioState.photos.length && toIdx < studioState.photos.length) {
        const coverItem = studioState.photos[studioState.coverIndex]
        const [moved] = studioState.photos.splice(fromIdx, 1)
        studioState.photos.splice(toIdx, 0, moved)
        const nextCover = studioState.photos.indexOf(coverItem)
        if (nextCover >= 0) studioState.coverIndex = nextCover
        syncStudioUploadList()
      }
      return
    }
    draggingPhotoIdx = null
  }
  const zone = e.target.closest('[data-dropzone]')
  if (!zone) return
  e.preventDefault()
  zone.classList.remove('dragover')
  await handleStudioFiles(e.dataTransfer?.files)
})

document.addEventListener('play', (e) => {
  const el = e.target
  if (!el || el.tagName !== 'VIDEO' || !main.contains(el)) return
  if (el.muted) return
  if (isAudioPlaying || (bgAudioEl && !bgAudioEl.paused)) {
    stopPresetTrack()
    if (bgAudioEl) bgAudioEl.pause()
    isAudioPlaying = false
    updateAudioQuickBtn()
  }
}, true)

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target?.matches?.('[data-video-url-input]')) {
    e.preventDefault()
    const ok = addExternalVideoUrl(e.target.value)
    if (ok) e.target.value = ''
    return
  }
  if (e.altKey || e.metaKey || e.ctrlKey || e.target.matches('input,select,textarea')) return
  if (e.key === 'Escape' && isTopMenuOpen) {
    closeTopMenu()
    return
  }
  const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
  if (viewer.open) {
    if (dir) showPhoto(position + dir)
    return
  }
  if (dir && page === 'work' && scrollY < innerHeight * 0.75) select(current + dir, dir)
  else if (e.key === 'Escape' && page !== 'work') location.hash = 'work'
})

function introduce() {
  const intro = document.querySelector('#intro')
  if (!intro || page !== 'work' || reduced.matches) {
    intro?.remove()
    return
  }
  intro.innerHTML = `<div class="loader">
    <div class="piles">
      ${projects
        .slice(0, 5)
        .map((p) => `<img src="${escapeHtml(sanitizeUrl(p.cover))}" alt="" fetchpriority="high" />`)
        .join('')}
      ${smile}
    </div>
    <div class="loader-label">Đang mở trang kỷ niệm…</div>
    <div class="loadbar"><i></i></div>
  </div>`
  intro.hidden = false
  const ready = [
    document.fonts.ready,
    main.querySelector('img')?.decode(),
    ...[...intro.querySelectorAll('img')].map((image) => image.decode()),
  ]
  let count = 0
  const advance = () => intro.style.setProperty('--loaded', ++count / ready.length)
  const done = Promise.all(ready.map((task) => Promise.resolve(task).then(advance, advance)))
  const finish = () => intro.remove()
  const exit = () => {
    if (!intro.isConnected) return
    intro.classList.add('leave')
    setTimeout(() => {
      if (intro.isConnected)
        intro.querySelector('.loader-label').textContent = 'Sẵn sàng xem ảnh!'
    }, 360)
    intro.addEventListener('animationend', (e) => {
      if (e.target === intro) finish()
    })
  }
  Promise.race([done, new Promise((resolve) => setTimeout(resolve, 1600))]).then(exit)
  setTimeout(finish, 2900)
  window.addEventListener('keydown', finish, { once: true })
  window.addEventListener('pointerdown', finish, { once: true })
}

// Ambient Floating Particles Engine (5 poetic presets: petals, snow, leaves, dust, fireflies)
const particleCanvasEl = document.getElementById('ambient-particles')
const particleCtx = particleCanvasEl ? particleCanvasEl.getContext('2d') : null
const particleState = {
  raf: 0,
  lastTs: 0,
  width: 0,
  height: 0,
  dpr: 1,
  type: '',
  targetCount: 0,
  enabled: false,
  items: [],
}

const LEAF_PALETTE = ['#e07b39', '#d99228', '#c64e2e', '#e9b44c', '#b8532a']

function getParticleTargetCount(type, density, w, h) {
  const areaFactor = Math.max(0.65, Math.min(1.6, (w * h) / (1280 * 760)))
  const baseByType = {
    petals: 34,
    snow: 62,
    leaves: 24,
    dust: 48,
    fireflies: 28,
  }
  const base = baseByType[type] || 36
  return Math.max(8, Math.round(base * (density / 50) * areaFactor))
}

function makeAmbientParticle(type, w, h, scatterY = true) {
  const rand = (min, max) => min + Math.random() * (max - min)
  if (type === 'petals') {
    return {
      x: rand(-20, w + 20),
      y: scatterY ? rand(-20, h + 20) : rand(-40, -10),
      size: rand(5.5, 11),
      vy: rand(22, 48),
      vx: rand(-12, 18),
      swayAmp: rand(14, 34),
      swaySpeed: rand(0.7, 1.45),
      phase: rand(0, Math.PI * 2),
      rot: rand(0, Math.PI * 2),
      rotSpeed: rand(-0.9, 0.9),
      flip: rand(0, Math.PI * 2),
      flipSpeed: rand(1.1, 2.4),
      alpha: rand(0.55, 0.9),
      tint: Math.random() < 0.5 ? '#ffc4d6' : '#ffa7c0',
    }
  }
  if (type === 'snow') {
    const size = rand(1.6, 5.2)
    return {
      x: rand(-10, w + 10),
      y: scatterY ? rand(-10, h + 10) : rand(-20, -4),
      size,
      vy: 16 + size * 7.2 + rand(-4, 6),
      vx: rand(-8, 12),
      swayAmp: rand(8, 22),
      swaySpeed: rand(0.5, 1.2),
      phase: rand(0, Math.PI * 2),
      alpha: rand(0.45, 0.92),
    }
  }
  if (type === 'leaves') {
    return {
      x: rand(-24, w + 24),
      y: scatterY ? rand(-24, h + 24) : rand(-48, -14),
      size: rand(8, 15.5),
      vy: rand(18, 38),
      vx: rand(-8, 22),
      swayAmp: rand(24, 52),
      swaySpeed: rand(0.55, 1.15),
      phase: rand(0, Math.PI * 2),
      rot: rand(0, Math.PI * 2),
      rotSpeed: rand(-0.85, 0.85),
      flip: rand(0, Math.PI * 2),
      flipSpeed: rand(0.8, 1.7),
      alpha: rand(0.62, 0.92),
      color: LEAF_PALETTE[Math.floor(Math.random() * LEAF_PALETTE.length)],
    }
  }
  if (type === 'dust') {
    return {
      x: rand(0, w),
      y: scatterY ? rand(0, h) : h + rand(4, 24),
      size: rand(1.4, 4.4),
      vy: -rand(8, 24),
      vx: rand(-10, 12),
      phase: rand(0, Math.PI * 2),
      pulseSpeed: rand(0.9, 2.2),
      alpha: rand(0.32, 0.82),
    }
  }
  // fireflies
  return {
    x: rand(0, w),
    y: rand(0, h),
    size: rand(2.2, 4.8),
    vx: rand(-16, 16),
    vy: rand(-14, 14),
    phase: rand(0, Math.PI * 2),
    pulseSpeed: rand(0.8, 1.9),
    wanderSpeed: rand(0.35, 0.85),
    alpha: rand(0.55, 1),
  }
}

function resizeParticleCanvas() {
  if (!particleCanvasEl || !particleCtx) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = window.innerWidth
  const h = window.innerHeight
  if (w === particleState.width && h === particleState.height && dpr === particleState.dpr) return
  particleState.width = w
  particleState.height = h
  particleState.dpr = dpr
  particleCanvasEl.width = Math.round(w * dpr)
  particleCanvasEl.height = Math.round(h * dpr)
  particleCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
}

function drawAmbientParticle(ctx, p, type, timeSec) {
  ctx.save()
  if (type === 'petals') {
    ctx.translate(p.x, p.y)
    ctx.rotate(p.rot)
    const squashY = 0.42 + Math.abs(Math.cos(p.flip)) * 0.58
    ctx.scale(1, squashY)
    ctx.globalAlpha = p.alpha
    const s = p.size
    ctx.beginPath()
    ctx.moveTo(0, -s)
    ctx.bezierCurveTo(s * 0.95, -s * 0.65, s * 0.9, s * 0.6, 0, s)
    ctx.bezierCurveTo(-s * 0.9, s * 0.6, -s * 0.95, -s * 0.65, 0, -s)
    ctx.closePath()
    ctx.fillStyle = p.tint
    ctx.fill()
    ctx.lineWidth = 0.6
    ctx.strokeStyle = 'rgba(180, 92, 120, 0.25)'
    ctx.stroke()
  } else if (type === 'snow') {
    ctx.translate(p.x, p.y)
    ctx.globalAlpha = p.alpha
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, p.size * 1.4)
    g.addColorStop(0, 'rgba(255, 255, 255, 0.98)')
    g.addColorStop(0.55, 'rgba(242, 248, 255, 0.72)')
    g.addColorStop(1, 'rgba(242, 248, 255, 0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, p.size * 1.4, 0, Math.PI * 2)
    ctx.fill()
    ctx.lineWidth = 0.45
    ctx.strokeStyle = 'rgba(120, 140, 165, 0.22)'
    ctx.beginPath()
    ctx.arc(0, 0, p.size * 0.72, 0, Math.PI * 2)
    ctx.stroke()
  } else if (type === 'leaves') {
    ctx.translate(p.x, p.y)
    ctx.rotate(p.rot)
    const squashX = 0.45 + Math.abs(Math.cos(p.flip)) * 0.55
    ctx.scale(squashX, 1)
    ctx.globalAlpha = p.alpha
    const s = p.size
    ctx.beginPath()
    ctx.moveTo(0, -s)
    ctx.quadraticCurveTo(s * 0.85, -s * 0.2, 0, s)
    ctx.quadraticCurveTo(-s * 0.85, -s * 0.2, 0, -s)
    ctx.closePath()
    ctx.fillStyle = p.color
    ctx.fill()
    ctx.strokeStyle = 'rgba(70, 32, 12, 0.28)'
    ctx.lineWidth = 0.8
    ctx.beginPath()
    ctx.moveTo(0, -s * 0.75)
    ctx.lineTo(0, s * 0.88)
    ctx.stroke()
  } else if (type === 'dust') {
    const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(timeSec * p.pulseSpeed + p.phase))
    ctx.globalAlpha = p.alpha * twinkle
    const r = p.size * 2.1
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r)
    g.addColorStop(0, 'rgba(255, 246, 204, 0.96)')
    g.addColorStop(0.45, 'rgba(255, 214, 122, 0.52)')
    g.addColorStop(1, 'rgba(255, 214, 122, 0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
    ctx.fill()
  } else {
    // fireflies
    const pulse = 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.sin(timeSec * p.pulseSpeed + p.phase), 1.7)
    ctx.globalAlpha = p.alpha * pulse
    const r = p.size * 3.8
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r)
    g.addColorStop(0, 'rgba(255, 252, 208, 1)')
    g.addColorStop(0.28, 'rgba(255, 224, 102, 0.78)')
    g.addColorStop(0.65, 'rgba(255, 194, 48, 0.22)')
    g.addColorStop(1, 'rgba(255, 194, 48, 0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

function stepAmbientParticles(ts) {
  particleState.raf = 0
  if (!particleState.enabled || document.hidden || reduced.matches || !particleCtx) return

  const dt = particleState.lastTs ? Math.min(0.05, (ts - particleState.lastTs) / 1000) : 0.016
  particleState.lastTs = ts
  const timeSec = ts / 1000
  const { width: w, height: h, type } = particleState

  particleCtx.clearRect(0, 0, w, h)

  for (let i = 0; i < particleState.items.length; i++) {
    const p = particleState.items[i]
    if (type === 'petals' || type === 'leaves') {
      p.y += p.vy * dt
      p.x += (p.vx + Math.sin(timeSec * p.swaySpeed + p.phase) * p.swayAmp) * dt
      p.rot += p.rotSpeed * dt
      p.flip += p.flipSpeed * dt
      if (p.y > h + 30 || p.x < -60 || p.x > w + 60) {
        particleState.items[i] = makeAmbientParticle(type, w, h, false)
      }
    } else if (type === 'snow') {
      p.y += p.vy * dt
      p.x += (p.vx + Math.sin(timeSec * p.swaySpeed + p.phase) * p.swayAmp) * dt
      if (p.y > h + 16 || p.x < -30 || p.x > w + 30) {
        particleState.items[i] = makeAmbientParticle(type, w, h, false)
      }
    } else if (type === 'dust') {
      p.y += p.vy * dt
      p.x += (p.vx + Math.sin(timeSec * 0.6 + p.phase) * 10) * dt
      if (p.y < -20 || p.x < -20 || p.x > w + 20) {
        particleState.items[i] = makeAmbientParticle(type, w, h, false)
      }
    } else {
      // fireflies
      p.x += (p.vx + Math.sin(timeSec * p.wanderSpeed + p.phase) * 18) * dt
      p.y += (p.vy + Math.cos(timeSec * p.wanderSpeed * 0.85 + p.phase) * 15) * dt
      if (p.x < -24) p.x = w + 18
      if (p.x > w + 24) p.x = -18
      if (p.y < -24) p.y = h + 18
      if (p.y > h + 24) p.y = -18
    }
    drawAmbientParticle(particleCtx, particleState.items[i], type, timeSec)
  }

  particleState.raf = requestAnimationFrame(stepAmbientParticles)
}

function stopAmbientParticlesLoop() {
  if (particleState.raf) {
    cancelAnimationFrame(particleState.raf)
    particleState.raf = 0
  }
  particleState.lastTs = 0
}

function syncAmbientParticles() {
  if (!particleCanvasEl || !particleCtx) return
  const prefs = getActivePrefs()
  const studioOverride =
    guestParticleOverride === null && page === 'post' && studioState.particleType
      ? String(studioState.particleType)
      : null
  const activeOverride = guestParticleOverride !== null ? guestParticleOverride : studioOverride
  const hasOverride = activeOverride !== null
  const overrideVal = String(activeOverride || '')
  const shouldRun = hasOverride
    ? Boolean(overrideVal && overrideVal !== 'off' && !reduced.matches)
    : prefs.particlesEnabled === true && !reduced.matches
  particleState.enabled = shouldRun
  particleCanvasEl.classList.toggle('is-active', shouldRun)

  if (!shouldRun) {
    stopAmbientParticlesLoop()
    particleCtx.clearRect(0, 0, particleState.width, particleState.height)
    return
  }

  resizeParticleCanvas()
  const nextType = hasOverride ? overrideVal : prefs.particleType || 'petals'
  const nextDensity = Math.round(Math.max(15, Math.min(100, Number(prefs.particleDensity ?? 45))))
  const target = getParticleTargetCount(nextType, nextDensity, particleState.width, particleState.height)
  particleState.targetCount = target

  if (particleState.type !== nextType) {
    particleState.type = nextType
    particleState.items = Array.from({ length: target }, () =>
      makeAmbientParticle(nextType, particleState.width, particleState.height, true),
    )
  } else {
    while (particleState.items.length < target) {
      particleState.items.push(makeAmbientParticle(nextType, particleState.width, particleState.height, true))
    }
    if (particleState.items.length > target) {
      particleState.items.length = target
    }
  }

  if (!particleState.raf && !document.hidden) {
    particleState.raf = requestAnimationFrame(stepAmbientParticles)
  }
}

window.addEventListener('resize', () => {
  if (!particleState.enabled) return
  resizeParticleCanvas()
  syncAmbientParticles()
})
let lastCloudBackgroundSyncAt = 0
let backgroundSyncRunning = false

async function runSilentBackgroundSync({ force = false } = {}) {
  const user = context.state?.currentUser
  if (!user?.isCloud || user?.authExpired || sampleMode || backgroundSyncRunning) return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  const now = Date.now()
  if (!force && now - lastCloudBackgroundSyncAt < 15000) return
  lastCloudBackgroundSyncAt = now
  backgroundSyncRunning = true
  try {
    MemoryStore.clearLastSyncWarning?.()
    const [freshAlbums, freshNotes, freshPrefs] = await Promise.all([
      MemoryStore.getAllAlbums({ syncCloud: true }),
      MemoryStore.getGuestbook({ syncCloud: true }),
      MemoryStore.getMemberPrefsMap({ syncCloud: true, memberId: activeMemberId }),
    ])
    const hydrated = await hydrateLoadedAlbums(freshAlbums)
    const prefsChanged = JSON.stringify(freshPrefs) !== JSON.stringify(memberPrefsMap)
    const changed =
      prefsChanged ||
      hydrated.length !== userAlbums.length ||
      freshNotes.length !== userGuestbookNotes.length ||
      hydrated.some(
        (a, i) =>
          a.id !== userAlbums[i]?.id ||
          a.updatedAt !== userAlbums[i]?.updatedAt ||
          a.cover !== userAlbums[i]?.cover,
      )
    if (changed) {
      userAlbums = hydrated
      userGuestbookNotes = freshNotes
      memberPrefsMap = freshPrefs
      syncActiveDataset()
      refreshProjects()
      render(true, true)
    }
  } catch {
    // Silent retry on next visibilitychange / online event
  } finally {
    backgroundSyncRunning = false
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopAmbientParticlesLoop()
    return
  }
  if (particleState.enabled && !particleState.raf) {
    particleState.raf = requestAnimationFrame(stepAmbientParticles)
  }
  runSilentBackgroundSync()
})

window.addEventListener('online', () => {
  runSilentBackgroundSync({ force: true })
})

async function bootstrap() {
  render(true)
  introduce()
  try {
    const [
      loadedAlbums,
      loadedMembers,
      loadedLinks,
      loadedHidden,
      loadedThemes,
      loadedPrefs,
      loadedActiveId,
      loadedNotes,
    ] = await Promise.all([
      MemoryStore.getAllAlbums({ syncCloud: true }),
      MemoryStore.getMembers(),
      MemoryStore.getLinks(),
      MemoryStore.getHiddenMap(),
      MemoryStore.getThemesMap(),
      MemoryStore.getMemberPrefsMap({
        syncCloud: true,
        memberId: context.state?.currentUser?.memberId || '',
      }),
      MemoryStore.getActiveMemberId(),
      MemoryStore.getGuestbook({ syncCloud: true }),
    ])
    const hydratedAlbums = await hydrateLoadedAlbums(loadedAlbums)

    const changed =
      hydratedAlbums.length !== userAlbums.length ||
      loadedNotes.length !== userGuestbookNotes.length ||
      loadedMembers.length !== members.length ||
      JSON.stringify(loadedLinks) !== JSON.stringify(memberLinks) ||
      JSON.stringify(loadedThemes) !== JSON.stringify(themesMap) ||
      JSON.stringify(loadedPrefs) !== JSON.stringify(memberPrefsMap) ||
      loadedActiveId !== activeMemberId ||
      Object.keys(loadedHidden).length > 0 ||
      hydratedAlbums.some(
        (a, i) =>
          a.id !== userAlbums[i]?.id ||
          a.updatedAt !== userAlbums[i]?.updatedAt ||
          a.shareMode !== userAlbums[i]?.shareMode ||
          a.cover !== userAlbums[i]?.cover,
      )

    userAlbums = hydratedAlbums
    userGuestbookNotes = loadedNotes
    userMembers = loadedMembers
    userMemberLinks = loadedLinks
    hiddenMap = loadedHidden
    themesMap = loadedThemes
    memberPrefsMap = loadedPrefs
    const sessionMemberId = context.state?.currentUser?.memberId
    userActiveMemberId =
      sessionMemberId && loadedMembers.some((m) => m.id === sessionMemberId)
        ? sessionMemberId
        : loadedActiveId
    syncActiveDataset()
    refreshProjects()

    await loadMemberMedia(activeMemberId)
    setPageColors(getCurrentColorAlbum())
    renderMilestoneBar()

    if (changed || page === 'contact' || page === 'circle') {
      render(true)
    } else if (isTopMenuOpen) {
      syncTopMenuUI()
    }
  } catch (err) {
    console.error('Lỗi tải dữ liệu lưu trữ:', err)
  }
}



  context.registerService('appState', {
    get allAlbums() { return allAlbums },
    get guestbookNotes() { return guestbookNotes },
    get hasUserAlbums() { return userAlbums.length > 0 },
    get isLoggedIn() { return Boolean(context.state?.currentUser) },
    get sampleMode() { return sampleMode },
    get members() { return members },
    get memberLinks() { return memberLinks },
    get hiddenMap() { return hiddenMap },
    get themesMap() { return themesMap },
    get activeMemberId() { return activeMemberId },
    get activeBgDataUrl() { return activeBgDataUrl },
    get defaultBgHidden() { return isDefaultBgHidden() },
    get colorSchemePref() { return getColorSchemePref() },
    get resolvedColorScheme() { return document.documentElement.dataset.colorScheme || 'dark' },
    get activeAudioRec() { return activeAudioRec },
    get isAudioPlaying() { return isAudioPlaying },
    get projects() { return projects },
    get page() { return page },
    get homeFilter() { return homeFilter },
    get featuredAlbumByCategory() { return getFeaturedAlbumMap() },
    getFeaturedAlbumForFilter,
    get indexFilter() { return indexFilter },
    get circleScope() { return circleScope },
    get circleTab() { return circleTab },
    get showHiddenPanel() { return showHiddenPanel },
    get openMenuSection() { return [...openMenuSections][0] || null },
    get openMenuSections() { return openMenuSections },
    get editingTimerId() { return editingTimerId },
    get timerNotice() { return timerNotice },
    get main() { return main },
    get guestView() { return Boolean(context.state?.guestView?.enabled || ownerPreviewAlbum) },
    getAccessibleAlbums,
    getActivePrefs,
    getActiveSortOrder,
    getMemberById,
    getMemberDisplay,
    num,
    enterGuestPreview(album) {
      if (!album) return
      ownerPreviewAlbum = { ...album, allowPhotoReuse: false, __isOwnerPreview: true }
      document.body.dataset.page = 'case'
      document.body.dataset.guestView = '1'
      const menuBtn = document.querySelector('[data-toggle-top-menu]')
      if (menuBtn) menuBtn.hidden = true
      const audioBtn = document.querySelector('[data-audio-toggle]')
      if (audioBtn) audioBtn.hidden = true
      if (caseFabEl) caseFabEl.hidden = true
      setPageColors(ownerPreviewAlbum)
      const previewAudioUrl = String(ownerPreviewAlbum.audioMedia?.url || '').trim()
      const previewHasAudio = Boolean(previewAudioUrl && /^(https:\/\/|\.\/|preset:\/\/[a-z0-9-]+$)/i.test(previewAudioUrl))
      if (isAlbumSealed(ownerPreviewAlbum)) {
        main.innerHTML = '<section class="capsule-main-placeholder" aria-hidden="true"></section>'
        photos = []
        chapters = []
        window.scrollTo({ top: 0, behavior: 'instant' })
        mountGuestUnboxCard(ownerPreviewAlbum, previewHasAudio, {
          allowExitPreview: true,
          onReveal: () => {
            if (!ownerPreviewAlbum) return
            main.innerHTML = study(ownerPreviewAlbum)
            photos = [...main.querySelectorAll('.zoom')]
            chapters = [...main.querySelectorAll('.chapter')]
            main.querySelectorAll('[data-enter]').forEach((el) => entrances.observe(el))
            updateChapters()
            syncAmbientParticles()
          },
        })
        return
      }
      main.innerHTML = study(ownerPreviewAlbum)
      photos = [...main.querySelectorAll('.zoom')]
      chapters = [...main.querySelectorAll('.chapter')]
      main.querySelectorAll('[data-enter]').forEach((el) => entrances.observe(el))
      updateChapters()
      window.scrollTo({ top: 0, behavior: 'instant' })
    },
    exitGuestPreview() {
      exitOwnerGuestPreview()
    },
    async reloadAlbums() {
      userAlbums = await hydrateLoadedAlbums(await MemoryStore.getAllAlbums({ syncCloud: true }))
      userGuestbookNotes = await MemoryStore.getGuestbook({ syncCloud: true })
      syncActiveDataset()
      refreshProjects()
      render(true, true)
    },
  })

  function exitOwnerGuestPreview() {
    if (!ownerPreviewAlbum) return
    const wasDraft = Boolean(ownerPreviewAlbum.__isGuestDraftPreview)
    cleanupOwnerOrDraftPreview({ restoreAudio: true })
    render(true)
    if (wasDraft && guestDraftReturnScroll > 0) {
      window.scrollTo({ top: guestDraftReturnScroll, behavior: 'instant' })
    }
  }

  function resetInMemoryAccountState() {
    sampleMode = false
    prevHashBeforeSample = '#work'
    document.body?.classList.remove('is-sample-preview')
    userAlbums = []
    userGuestbookNotes = []
    userMembers = []
    userMemberLinks = []
    userActiveMemberId = ''
    sampleActiveMemberId = ''
    allAlbums = []
    projects = []
    members = []
    memberLinks = []
    hiddenMap = {}
    themesMap = {}
    memberPrefsMap = {}
    guestbookNotes = []
    activeMemberId = ''
    activeBgDataUrl = null
    activeAudioRec = null
    isAudioPlaying = false
    if (activeAudioUrl) {
      try {
        URL.revokeObjectURL(activeAudioUrl)
      } catch {
        // ignore
      }
      activeAudioUrl = ''
    }
    if (bgAudioEl) {
      try {
        bgAudioEl.pause()
        bgAudioEl.removeAttribute('src')
      } catch {
        // ignore
      }
    }
    current = 0
    homeFilter = 'all'
    indexFilter = 'all'
    indexQuery = ''
    ownerPreviewAlbum = null
  }

  async function start(session) {
    if (started) {
      resetInMemoryAccountState()
      if (session?.memberId) activeMemberId = session.memberId
      await bootstrap()
      return
    }
    started = true
    context.on('auth:changed', async (evt) => {
      const nextSession = evt?.detail
      const draftHasText = Boolean(
        guestDraftSnapshot &&
          (String(guestDraftSnapshot.story || '').trim() ||
            String(guestDraftSnapshot.lead || '').trim() ||
            String(guestDraftSnapshot.quote || '').trim() ||
            String(guestDraftSnapshot.title || '').trim()),
      )
      const shouldAutoPublish =
        pendingGuestDraftPublish &&
        Boolean(nextSession) &&
        Boolean(guestDraftSnapshot) &&
        (studioState.photos.length > 0 || draftHasText)
      const draftSnapToPublish = shouldAutoPublish ? guestDraftSnapshot : null
      if (ownerPreviewAlbum?.__isGuestDraftPreview) {
        cleanupOwnerOrDraftPreview({ restoreAudio: true })
      }
      resetInMemoryAccountState()
      if (!nextSession) {
        pendingGuestDraftPublish = false
        if (context.state) context.state.isServerAdmin = false
        activeMemberId = 'guest-trial'
        setPageColors(null)
        renderMilestoneBar()
        render(true)
        return
      }
      if (context.state) {
        const verifiedGoogleAdmin =
          nextSession.authProvider === 'google' && MemoryStore.admin?.isAdminSession?.() === true
        context.state.isServerAdmin = verifiedGoogleAdmin
      }
      if (nextSession.memberId) activeMemberId = nextSession.memberId
      await bootstrap()
      if (shouldAutoPublish && draftSnapToPublish) {
        pendingGuestDraftPublish = false
        await publishStudioDraft(draftSnapToPublish, { fromGuestDraft: true })
      }
    })
    context.on('siteconfig:changed', () => {
      if (isTopMenuOpen) syncTopMenuUI()
    })
    if (!session) {
      activeMemberId = 'guest-trial'
    }
    await bootstrap()
  }

  function mountGuestUnboxCard(album, hasAudio, { allowExitPreview = false, onReveal = null } = {}) {
    clearCapsuleTimer()
    document.getElementById('guest-unbox-overlay')?.remove()
    const sender = String(album.ownerDisplay || '').trim() || 'Người gửi kỷ niệm'
    const title = String(album.title || 'Trang kỷ niệm').trim()
    const audioName = String(album.audioMedia?.name || '').trim()
    const unlockMs = getAlbumUnlockMs(album)
    const sealed = unlockMs > Date.now()
    const unlockHint = String(album.unlockHint || album.audioMedia?.unlockHint || '').trim()
    const overlay = document.createElement('div')
    overlay.id = 'guest-unbox-overlay'
    overlay.className = sealed ? 'guest-unbox-overlay capsule-overlay' : 'guest-unbox-overlay'
    overlay.setAttribute('role', 'dialog')
    overlay.setAttribute('aria-modal', 'true')
    overlay.setAttribute('aria-label', sealed ? `Hộp thời gian đang niêm phong: ${title}` : `Mở trang kỷ niệm ${title}`)
    const safeCover = sanitizeUrl(album.cover)
    const coverHtml = safeCover
      ? `<img class="guest-unbox-bg" src="${escapeHtml(safeCover)}" alt="" decoding="async" />`
      : ''

    const pad2 = (n) => String(Math.max(0, Math.floor(n))).padStart(2, '0')
    const renderCountdownHtml = (diffMs) => {
      const totalSec = Math.max(0, Math.ceil(diffMs / 1000))
      const days = Math.floor(totalSec / 86400)
      const hours = Math.floor((totalSec % 86400) / 3600)
      const mins = Math.floor((totalSec % 3600) / 60)
      const secs = totalSec % 60
      return `<div class="capsule-unit"><span class="capsule-num">${pad2(days)}</span><span class="capsule-lbl">Ngày</span></div>
        <div class="capsule-unit"><span class="capsule-num">${pad2(hours)}</span><span class="capsule-lbl">Giờ</span></div>
        <div class="capsule-unit"><span class="capsule-num">${pad2(mins)}</span><span class="capsule-lbl">Phút</span></div>
        <div class="capsule-unit"><span class="capsule-num">${pad2(secs)}</span><span class="capsule-lbl">Giây</span></div>`
    }

    if (sealed) {
      const diffInit = Math.max(0, unlockMs - Date.now())
      overlay.innerHTML = `${coverHtml}
        <div class="guest-unbox-scrim capsule-scrim" aria-hidden="true"></div>
        <div class="guest-unbox-card capsule-card">
          <p class="guest-unbox-eyebrow">Hộp thời gian từ ${escapeHtml(sender)}</p>
          <h2 class="guest-unbox-title">${escapeHtml(title)}</h2>
          <p class="capsule-status-line" data-capsule-status>Sẽ mở niêm phong vào ${escapeHtml(formatUnlockDateTime(unlockMs))}</p>
          <div class="capsule-countdown" data-capsule-countdown role="timer" aria-live="off">${renderCountdownHtml(diffInit)}</div>
          ${unlockHint ? `<p class="capsule-hint">${escapeHtml(unlockHint)}</p>` : ''}
          ${
            hasAudio
              ? `<p class="guest-unbox-audio-hint">♪ Có nhạc nền${audioName ? ` · ${escapeHtml(audioName)}` : ''} khi mở khóa</p>`
              : ''
          }
          <button type="button" class="guest-unbox-btn capsule-open-btn" data-guest-unbox-open disabled>
            Đang niêm phong
          </button>
          ${
            allowExitPreview
              ? '<button type="button" class="capsule-exit-preview" data-capsule-exit-preview>← Thoát xem thử</button>'
              : ''
          }
        </div>`
    } else {
      overlay.innerHTML = `${coverHtml}
        <div class="guest-unbox-scrim" aria-hidden="true"></div>
        <div class="guest-unbox-card">
          <p class="guest-unbox-eyebrow">Thiệp kỷ niệm từ ${escapeHtml(sender)}</p>
          <h2 class="guest-unbox-title">${escapeHtml(title)}</h2>
          ${
            hasAudio
              ? `<p class="guest-unbox-audio-hint">♪ Có nhạc nền kèm theo${audioName ? ` · ${escapeHtml(audioName)}` : ''}</p>`
              : ''
          }
          <button type="button" class="guest-unbox-btn" data-guest-unbox-open>
            ${hasAudio ? 'Mở kỷ niệm &amp; nghe nhạc' : 'Mở kỷ niệm'}
          </button>
        </div>`
    }

    document.documentElement.classList.add('has-guest-unbox')
    document.body.appendChild(overlay)

    const openBtn = overlay.querySelector('[data-guest-unbox-open]')
    const exitPreviewBtn = overlay.querySelector('[data-capsule-exit-preview]')
    if (exitPreviewBtn) {
      exitPreviewBtn.addEventListener('click', () => exitOwnerGuestPreview())
    }

    let opened = false
    const handleOpen = () => {
      if (opened || openBtn?.disabled) return
      opened = true
      if (hasAudio) {
        const recUrl = String(album.audioMedia?.url || '').trim()
        if (recUrl && isPresetAudioUrl(recUrl)) {
          unlockPresetAudio()
        }
      }
      clearCapsuleTimer()
      if (typeof onReveal === 'function') {
        try {
          onReveal()
        } catch (err) {
          console.error('Lỗi mở nội dung niêm phong:', err)
        }
      }
      if (hasAudio) {
        const recUrl = String(album.audioMedia?.url || '').trim()
        if (recUrl && isPresetAudioUrl(recUrl)) {
          const vol = Math.max(0, Math.min(1, Number(getActivePrefs().audioVolume ?? 0.6)))
          Promise.resolve(playPresetTrack(recUrl, { volume: vol }))
            .then((ok) => {
              audioAutoplayBlocked = !ok
              isAudioPlaying = Boolean(ok)
              updateAudioQuickBtn()
            })
            .catch(() => {
              audioAutoplayBlocked = true
              isAudioPlaying = false
              updateAudioQuickBtn()
            })
        } else if (bgAudioEl) {
          if (!bgAudioEl.src) syncAudioElement(false)
          bgAudioEl
            .play()
            .then(() => {
              audioAutoplayBlocked = false
              isAudioPlaying = true
              updateAudioQuickBtn()
            })
            .catch(() => {
              audioAutoplayBlocked = true
              isAudioPlaying = false
              updateAudioQuickBtn()
            })
        }
      }
      overlay.classList.add('is-opening')
      document.documentElement.classList.remove('has-guest-unbox')
      setTimeout(() => overlay.remove(), 460)
    }
    openBtn?.addEventListener('click', handleOpen)

    if (sealed) {
      const countdownEl = overlay.querySelector('[data-capsule-countdown]')
      const statusEl = overlay.querySelector('[data-capsule-status]')
      const tick = () => {
        if (!overlay.isConnected) {
          clearCapsuleTimer()
          return
        }
        const remaining = unlockMs - Date.now()
        if (remaining <= 0) {
          clearCapsuleTimer()
          if (countdownEl) countdownEl.hidden = true
          if (statusEl) statusEl.textContent = 'Đã đến giờ hẹn — bạn có thể mở hộp thời gian ngay bây giờ.'
          if (openBtn) {
            openBtn.disabled = false
            openBtn.textContent = hasAudio ? 'Mở niêm phong & nghe nhạc' : 'Mở niêm phong'
            openBtn.focus({ preventScroll: true })
          }
          return
        }
        if (countdownEl) countdownEl.innerHTML = renderCountdownHtml(remaining)
      }
      capsuleTimerId = setInterval(tick, 1000)
    }
  }

  async function startGuestView(publicAlbum) {
    if (!publicAlbum) return
    started = true
    page = 'case'
    document.body.dataset.page = 'case'
    document.body.dataset.guestView = '1'
    document.documentElement.classList.add('is-public-guest-view')
    const menuBtn = document.querySelector('[data-toggle-top-menu]')
    if (menuBtn) menuBtn.hidden = true

    const rawAudioUrl =
      publicAlbum.audioMedia && typeof publicAlbum.audioMedia.url === 'string'
        ? publicAlbum.audioMedia.url.trim()
        : ''
    const hasPublicAudio = Boolean(rawAudioUrl && /^(https:\/\/|\.\/|preset:\/\/[a-z0-9-]+$)/i.test(rawAudioUrl))
    const rawUnlockAt = publicAlbum.unlockAt ?? publicAlbum.audioMedia?.unlockAt ?? ''
    const parsedUnlockMs = rawUnlockAt ? Date.parse(String(rawUnlockAt).trim()) : NaN
    const unlockAt = Number.isFinite(parsedUnlockMs) && parsedUnlockMs > 0
      ? new Date(parsedUnlockMs).toISOString()
      : ''
    const unlockHint = unlockAt
      ? String(publicAlbum.unlockHint ?? publicAlbum.audioMedia?.unlockHint ?? '').trim().slice(0, 140)
      : ''
    const rawParticle = String(publicAlbum.particleType || '').trim().toLowerCase()
    const cleanParticle = ['off', 'petals', 'snow', 'leaves', 'dust', 'fireflies'].includes(rawParticle)
      ? rawParticle
      : 'off'
    const decodedGuestStyle = decodeAlbumStyleCfgLocal(publicAlbum.audioMedia?.styleCfg || '')
    const guestStyle = normalizeAlbumStyle({
      mood: publicAlbum.mood ?? decodedGuestStyle.mood,
      textSize: publicAlbum.textSize ?? decodedGuestStyle.textSize,
      fontStyle: publicAlbum.fontStyle ?? decodedGuestStyle.fontStyle,
      bgOverlay: publicAlbum.bgOverlay ?? decodedGuestStyle.bgOverlay,
      bgBlur: publicAlbum.bgBlur ?? decodedGuestStyle.bgBlur,
    })
    const guestStyleCfg = encodeAlbumStyleCfgLocal(guestStyle)
    const normalized = {
      ...publicAlbum,
      ownerDisplay: String(publicAlbum.ownerDisplay || '').trim(),
      cover:
        publicAlbum.cover ||
        publicAlbum.coverMedia?.url ||
        (Array.isArray(publicAlbum.gallery) && publicAlbum.gallery[0]?.src) ||
        '',
      audioMedia: hasPublicAudio
        ? {
            url: rawAudioUrl,
            name: String(publicAlbum.audioMedia?.name || 'Nhạc nền').trim().slice(0, 120) || 'Nhạc nền',
            ...(publicAlbum.audioMedia?.mimeType
              ? { mimeType: String(publicAlbum.audioMedia.mimeType).trim().slice(0, 80) }
              : {}),
            ...(unlockAt ? { unlockAt } : {}),
            ...(unlockHint ? { unlockHint } : {}),
            ...(guestStyleCfg ? { styleCfg: guestStyleCfg } : {}),
          }
        : unlockAt || guestStyleCfg
          ? {
              url: '',
              name: '',
              ...(unlockAt ? { unlockAt } : {}),
              ...(unlockHint ? { unlockHint } : {}),
              ...(guestStyleCfg ? { styleCfg: guestStyleCfg } : {}),
            }
          : null,
      unlockAt,
      unlockHint,
      mood: guestStyle.mood,
      textSize: guestStyle.textSize,
      fontStyle: guestStyle.fontStyle,
      bgOverlay: guestStyle.bgOverlay,
      bgBlur: guestStyle.bgBlur,
      particleType: cleanParticle,
      allowPhotoReuse: false,
    }
    guestParticleOverride = cleanParticle
    if (hasPublicAudio) {
      activeAudioRec = {
        url: normalized.audioMedia.url,
        name: normalized.audioMedia.name,
        type: normalized.audioMedia.mimeType || (isPresetAudioUrl(rawAudioUrl) ? 'audio/preset' : 'audio/mpeg'),
      }
      syncAudioElement(false)
    } else {
      activeAudioRec = null
      syncAudioElement(false)
    }
    allAlbums = [normalized]
    projects = [normalized]
    setPageColors(normalized)
    document.title = `${normalized.title || 'Kỷ niệm'} — LuuKyNiem.com`
    if (caseFabEl) caseFabEl.hidden = true

    const revealGuestContent = () => {
      syncAmbientParticles()
      main.innerHTML = study(normalized)
      photos = [...main.querySelectorAll('.zoom')]
      chapters = [...main.querySelectorAll('.chapter')]
      main.querySelectorAll('[data-enter]').forEach((el) => entrances.observe(el))
      updateChapters()
    }

    if (isAlbumSealed(normalized)) {
      guestParticleOverride = 'off'
      syncAmbientParticles()
      guestParticleOverride = cleanParticle
      main.innerHTML = '<section class="capsule-main-placeholder" aria-hidden="true"></section>'
      photos = []
      chapters = []
      mountGuestUnboxCard(normalized, hasPublicAudio, { onReveal: revealGuestContent })
      return
    }

    revealGuestContent()
    mountGuestUnboxCard(normalized, hasPublicAudio)
  }

  return { start, startGuestView }
}
