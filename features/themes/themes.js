import { escapeHtml } from '../../core/dom.js'

// Theme registry and custom appearance helpers for Lưu Kỷ Niệm (Poster Đậm default).

export const THEMES = [
  {
    id: 'poster',
    name: 'Poster Đậm',
    audience: 'Gốc · Cá tính & tạp chí',
    surface: '#000000',
    color: '#ffffff',
    metaColor: '#000000',
    swatches: ['#000000', '#ff5b36', '#fff2a9'],
    isDark: true,
    keepDynamicAlbumColors: true,
  },
]

export const DEFAULT_MEMBER_THEMES = {
  'member-a': 'poster',
  'member-b': 'poster',
  'member-c': 'poster',
  'member-d': 'poster',
}

export function getThemeDef(themeId) {
  return THEMES.find((t) => t.id === themeId) || THEMES[0]
}

export function getActiveThemeId(memberId, themesMap) {
  const fromMap = themesMap && themesMap[memberId]
  if (fromMap && THEMES.some((t) => t.id === fromMap)) return fromMap
  const preset = DEFAULT_MEMBER_THEMES[memberId]
  if (preset && THEMES.some((t) => t.id === preset)) return preset
  return 'poster'
}

export const MAX_VISIBLE_TIMERS = 1

export const TIMER_STYLES = [
  {
    id: 'flip',
    name: 'Đồng hồ lật',
    desc: 'Thẻ lật cơ học có khe giữa',
  },
  {
    id: 'digital',
    name: 'Điện tử LED',
    desc: 'Khung số điện tử phát sáng',
  },
  {
    id: 'editorial',
    name: 'Poster đậm',
    desc: 'Chữ tạp chí Anton nổi bật',
  },
  {
    id: 'minimal',
    name: 'Tối giản',
    desc: 'Thanh mảnh, thoáng và gọn',
  },
  {
    id: 'stamp',
    name: 'Vé kỷ niệm',
    desc: 'Khung nét đứt kiểu bưu thiếp',
  },
]

export function getTimerStyleDef(styleId) {
  return TIMER_STYLES.find((s) => s.id === styleId) || TIMER_STYLES[0]
}

export const PARTICLE_TYPES = [
  { id: 'petals', name: 'Cánh hoa', desc: 'Cánh anh đào hồng dịu' },
  { id: 'snow', name: 'Tuyết rơi', desc: 'Bông tuyết trắng nhẹ nhàng' },
  { id: 'leaves', name: 'Lá rơi', desc: 'Lá thu vàng cam bay chậm' },
  { id: 'dust', name: 'Bụi sáng', desc: 'Hạt sáng nắng lung linh' },
  { id: 'fireflies', name: 'Đom đóm', desc: 'Đốm sáng ấm nhấp nháy' },
]

export function getParticleTypeDef(typeId) {
  return PARTICLE_TYPES.find((p) => p.id === typeId) || PARTICLE_TYPES[0]
}

export function getDefaultAppearancePrefs() {
  return {
    bgOverlay: 0.48,
    bgBlur: 0,
    customSurface: '',
    customColor: '',
    titleScale: 100,
    audioVolume: 0.6,
    audioLoop: true,
    audioName: '',
    timersVisible: true,
    timerStyle: 'flip',
    timers: [],
    sortOrder: 'newest',
    particlesEnabled: false,
    particleType: 'petals',
    particleDensity: 45,
  }
}

export function getMemberAppearance(memberId, prefsMap) {
  const base = getDefaultAppearancePrefs()
  const saved = prefsMap && prefsMap[memberId]
  if (!saved || typeof saved !== 'object') return base
  const validStyle = TIMER_STYLES.some((s) => s.id === saved.timerStyle)
    ? saved.timerStyle
    : base.timerStyle
  const validParticle = PARTICLE_TYPES.some((p) => p.id === saved.particleType)
    ? saved.particleType
    : base.particleType
  const densityNum = Number(saved.particleDensity)
  return {
    ...base,
    ...saved,
    timerStyle: validStyle,
    timersVisible: saved.timersVisible !== false,
    timers: Array.isArray(saved.timers) ? saved.timers : [],
    sortOrder: saved.sortOrder === 'oldest' ? 'oldest' : 'newest',
    particlesEnabled: saved.particlesEnabled === true,
    particleType: validParticle,
    particleDensity: Number.isFinite(densityNum)
      ? Math.max(15, Math.min(100, Math.round(densityNum)))
      : base.particleDensity,
  }
}

export function toLocalDatetimeInput(ms) {
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function formatTimerTargetDate(targetAt) {
  const d = new Date(targetAt)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} · ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function getTimerParts(timer, nowMs = Date.now()) {
  const targetMs = new Date(timer?.targetAt || '').getTime()
  const mode = timer?.mode === 'down' ? 'down' : 'up'
  const modeLabel = mode === 'down' ? 'Đếm ngược' : 'Đếm tới'
  if (Number.isNaN(targetMs)) {
    return {
      d: '00',
      h: '00',
      m: '00',
      s: '00',
      text: 'Chưa chọn ngày',
      sub: 'Thời gian không hợp lệ',
      reached: false,
      modeLabel,
    }
  }
  const pad = (n) => String(n).padStart(2, '0')
  const rawDiff = mode === 'down' ? targetMs - nowMs : nowMs - targetMs
  const abs = Math.abs(rawDiff)
  const totalSec = Math.floor(abs / 1000)
  const days = Math.floor(totalSec / 86400)
  const hours = Math.floor((totalSec % 86400) / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  const d = days >= 100 ? String(days) : pad(days)
  const h = pad(hours)
  const m = pad(mins)
  const s = pad(secs)
  const text = `${days > 0 ? `${days.toLocaleString('vi-VN')} ngày ` : ''}${h}:${m}:${s}`

  let sub = 'Đã trôi qua'
  let reached = false
  if (mode === 'down') {
    if (rawDiff >= 0) sub = 'Còn lại'
    else {
      sub = 'Đã qua mốc'
      reached = true
    }
  } else if (rawDiff < 0) {
    sub = 'Chưa đến mốc'
  }
  return { d, h, m, s, text, sub, reached, modeLabel }
}

export function formatTimerDuration(timer, nowMs = Date.now()) {
  return getTimerParts(timer, nowMs)
}

export function renderClockUnits(timerId, parts, styleId, scope) {
  const attr = scope === 'bar' ? 'data-bar-unit' : 'data-menu-unit'
  const units = [
    ['d', parts.d, 'Ngày'],
    ['h', parts.h, 'Giờ'],
    ['m', parts.m, 'Phút'],
    ['s', parts.s, 'Giây'],
  ]
  const safeId = escapeHtml(timerId)

  if (styleId === 'flip') {
    return `<span class="clk clk-flip">
      ${units
        .map(([k, val, label]) => {
          const safeVal = escapeHtml(val)
          const digitsHtml = String(val)
            .split('')
            .map((ch) => {
              const safeCh = escapeHtml(ch)
              return `<span class="flip-digit" data-val="${safeCh}">
                <span class="flip-base flip-base-top" aria-hidden="true"><span>${safeCh}</span></span>
                <span class="flip-base flip-base-bottom" aria-hidden="true"><span>${safeCh}</span></span>
                <span class="flip-leaf flip-leaf-top" aria-hidden="true"><span>${safeCh}</span></span>
                <span class="flip-leaf flip-leaf-bottom" aria-hidden="true"><span>${safeCh}</span></span>
              </span>`
            })
            .join('')
          return `<span class="flip-unit">
            <span class="flip-card" ${attr}="${safeId}:${k}" data-val="${safeVal}" aria-label="${safeVal} ${label}">
              ${digitsHtml}
            </span>
            <small>${label}</small>
          </span>`
        })
        .join('')}
    </span>`
  }

  if (styleId === 'digital') {
    return `<span class="clk clk-digital">
      ${units
        .map(
          ([k, val, label], idx) => `<span class="dig-unit">
            <span class="dig-num" ${attr}="${safeId}:${k}">${escapeHtml(val)}</span>
            <small>${label}</small>
          </span>${idx < 3 ? '<span class="dig-sep" aria-hidden="true">:</span>' : ''}`,
        )
        .join('')}
    </span>`
  }

  if (styleId === 'stamp') {
    return `<span class="clk clk-stamp">
      ${units
        .map(
          ([k, val, label]) => `<span class="stamp-unit">
            <strong ${attr}="${safeId}:${k}">${escapeHtml(val)}</strong>
            <small>${label}</small>
          </span>`,
        )
        .join('')}
    </span>`
  }

  if (styleId === 'minimal') {
    return `<span class="clk clk-minimal">
      ${units
        .map(
          ([k, val, label]) => `<span class="min-unit">
            <strong ${attr}="${safeId}:${k}">${escapeHtml(val)}</strong>
            <small>${label}</small>
          </span>`,
        )
        .join('')}
    </span>`
  }

  // Default: 'editorial' (Poster Đậm)
  return `<span class="clk clk-editorial">
    ${units
      .map(
        ([k, val, label], idx) => `<span class="ed-unit">
          <strong ${attr}="${safeId}:${k}">${escapeHtml(val)}</strong>
          <small>${label === 'Ngày' ? 'n' : label === 'Giờ' ? 'g' : label === 'Phút' ? 'p' : 's'}</small>
        </span>${idx < 3 ? '<span class="ed-sep" aria-hidden="true">·</span>' : ''}`,
      )
      .join('')}
  </span>`
}

export const COLOR_SCHEME_KEY = 'lkn_color_scheme'

export const COLOR_SCHEME_OPTIONS = [
  { id: 'dark', name: 'Tối', desc: 'Mặc định · Nền đen sâu, dịu mắt' },
  { id: 'light', name: 'Sáng', desc: 'Nền kem trắng thanh lịch, rõ nét' },
  { id: 'system', name: 'Theo trình duyệt', desc: 'Tự động theo thiết bị' },
]

export function getColorSchemePref() {
  try {
    const saved = globalThis.localStorage?.getItem(COLOR_SCHEME_KEY)
    if (saved === 'dark' || saved === 'light' || saved === 'system') return saved
  } catch {
    // Ignore storage quota issues
  }
  return 'dark'
}

export function resolveColorScheme(pref = getColorSchemePref()) {
  if (pref === 'light') return 'light'
  if (pref === 'dark') return 'dark'
  if (typeof globalThis.matchMedia === 'function') {
    return globalThis.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  }
  return 'dark'
}

export function getSchemePalette(resolved = resolveColorScheme()) {
  if (resolved === 'light') {
    return {
      scheme: 'light',
      surface: '#f8f6f0',
      elevated: '#ffffff',
      color: '#141414',
      accent: '#141414',
      accentWarm: '#f7d046',
      metaColor: '#f8f6f0',
    }
  }
  return {
    scheme: 'dark',
    surface: '#0d0d0d',
    elevated: '#121212',
    color: '#f5f5f5',
    accent: '#f7d046',
    accentWarm: '#f7d046',
    metaColor: '#0d0d0d',
  }
}

export function applyColorScheme(pref = getColorSchemePref()) {
  const safePref = pref === 'light' || pref === 'system' ? pref : 'dark'
  const resolved = resolveColorScheme(safePref)
  try {
    globalThis.localStorage?.setItem(COLOR_SCHEME_KEY, safePref)
  } catch {
    // Ignore storage quota issues
  }
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.colorSchemePref = safePref
    document.documentElement.dataset.colorScheme = resolved
  }
  return { pref: safePref, resolved, palette: getSchemePalette(resolved) }
}

export function applyThemeToDocument(themeId) {
  const def = getThemeDef(themeId)
  document.documentElement.dataset.theme = def.id
  try {
    localStorage.setItem('skn_active_theme', def.id)
  } catch {
    // Ignore storage quota issues
  }
  return def
}

export function applyCustomAppearance(prefs, bgDataUrl, showBg = true, resolvedScheme) {
  const root = document.documentElement
  const bgLayer = document.getElementById('app-bg-layer')
  const bgImg = bgLayer?.querySelector('.app-bg-img')
  const bgScrim = bgLayer?.querySelector('.app-bg-scrim')
  const scheme = resolvedScheme || root.dataset.colorScheme || 'dark'

  const hasBg = Boolean(bgDataUrl) && showBg
  root.classList.toggle('has-custom-bg', hasBg)
  if (bgImg) {
    bgImg.style.backgroundImage = hasBg ? `url("${bgDataUrl}")` : 'none'
    bgImg.style.filter = hasBg && prefs.bgBlur > 0 ? `blur(${prefs.bgBlur}px)` : 'none'
    bgImg.style.transform = hasBg && prefs.bgBlur > 0 ? 'scale(1.06)' : 'none'
  }
  if (bgScrim) {
    const rawOverlay = Number(prefs.bgOverlay ?? 0.42)
    const alpha = Math.max(0.12, Math.min(0.85, Number.isFinite(rawOverlay) ? rawOverlay : 0.42))
    if (!hasBg) {
      bgScrim.style.background = 'transparent'
    } else if (scheme === 'light') {
      bgScrim.style.background = `rgba(248, 246, 240, ${Math.min(0.72, Math.max(0.28, alpha * 0.82))})`
    } else {
      bgScrim.style.background = `rgba(8, 8, 10, ${alpha})`
    }
  }

  const scale = Math.max(85, Math.min(115, Number(prefs.titleScale || 100)))
  root.style.setProperty('--title-scale', (scale / 100).toFixed(2))
}

export function init() {
  return {
    THEMES,
    DEFAULT_MEMBER_THEMES,
    COLOR_SCHEME_KEY,
    COLOR_SCHEME_OPTIONS,
    getThemeDef,
    getActiveThemeId,
    getColorSchemePref,
    resolveColorScheme,
    getSchemePalette,
    applyColorScheme,
    MAX_VISIBLE_TIMERS,
    TIMER_STYLES,
    getTimerStyleDef,
    PARTICLE_TYPES,
    getParticleTypeDef,
    getDefaultAppearancePrefs,
    getMemberAppearance,
    toLocalDatetimeInput,
    formatTimerTargetDate,
    getTimerParts,
    formatTimerDuration,
    renderClockUnits,
    applyThemeToDocument,
    applyCustomAppearance,
  }
}
