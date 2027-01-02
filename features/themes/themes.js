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

export const PRESET_TRACKS = [
  { id: 'piano-morning', name: 'Piano buổi sáng', url: 'preset://piano-morning', desc: 'Ấm áp, chậm rãi' },
  { id: 'acoustic-breeze', name: 'Acoustic dịu nhẹ', url: 'preset://acoustic-breeze', desc: 'Mộc mạc, trong trẻo' },
  { id: 'lofi-rain', name: 'Lofi chiều mưa', url: 'preset://lofi-rain', desc: 'Êm ái, thư giãn' },
  { id: 'musicbox-dream', name: 'Hộp nhạc giấc mơ', url: 'preset://musicbox-dream', desc: 'Lấp lánh, ngọt ngào' },
  { id: 'ambient-warm', name: 'Hòa âm ấm áp', url: 'preset://ambient-warm', desc: 'Mênh mang, lắng đọng' },
]

export const ALBUM_TEXT_SIZES = [
  { id: 'sm', name: 'Nhỏ', desc: 'Gọn gàng' },
  { id: 'md', name: 'Vừa', desc: 'Mặc định' },
  { id: 'lg', name: 'Lớn', desc: 'Dễ đọc' },
]

export const ALBUM_FONT_STYLES = [
  { id: 'editorial', name: 'Tạp chí', desc: 'Anton & Be Vietnam Pro' },
  { id: 'modern', name: 'Hiện đại', desc: 'Archivo gọn nét' },
  { id: 'hand', name: 'Viết tay', desc: 'Mynerve ấm áp' },
]

export const MOOD_PRESETS = [
  {
    id: 'romance',
    name: 'Lãng mạn',
    desc: 'Hồng phấn · Cánh hoa · Hộp nhạc',
    paletteId: 'blush',
    textSize: 'md',
    fontStyle: 'hand',
    audioUrl: 'preset://musicbox-dream',
    audioName: 'Hộp nhạc giấc mơ',
    particleType: 'petals',
    bgOverlay: 42,
    bgBlur: 2,
  },
  {
    id: 'nostalgia',
    name: 'Hoài niệm',
    desc: 'Giấy ấm · Bụi sáng · Piano',
    paletteId: 'paper',
    textSize: 'md',
    fontStyle: 'editorial',
    audioUrl: 'preset://piano-morning',
    audioName: 'Piano buổi sáng',
    particleType: 'dust',
    bgOverlay: 52,
    bgBlur: 3,
  },
  {
    id: 'summer',
    name: 'Hè rực rỡ',
    desc: 'Vàng nắng · Lá rơi · Acoustic',
    paletteId: 'saffron',
    textSize: 'lg',
    fontStyle: 'modern',
    audioUrl: 'preset://acoustic-breeze',
    audioName: 'Acoustic dịu nhẹ',
    particleType: 'leaves',
    bgOverlay: 36,
    bgBlur: 0,
  },
  {
    id: 'minimal',
    name: 'Tối giản',
    desc: 'Xanh rừng · Không hạt · Yên tĩnh',
    paletteId: 'forest',
    textSize: 'sm',
    fontStyle: 'modern',
    audioUrl: '',
    audioName: '',
    particleType: 'off',
    bgOverlay: 56,
    bgBlur: 4,
  },
  {
    id: 'midnight',
    name: 'Đêm sao',
    desc: 'Xanh đêm · Đom đóm · Lofi mưa',
    paletteId: 'slate',
    textSize: 'md',
    fontStyle: 'editorial',
    audioUrl: 'preset://lofi-rain',
    audioName: 'Lofi chiều mưa',
    particleType: 'fireflies',
    bgOverlay: 62,
    bgBlur: 5,
  },
]

export function getPresetTrackId(url) {
  const m = /^preset:\/\/([a-z0-9-]+)$/i.exec(String(url || '').trim())
  if (!m) return ''
  const id = m[1].toLowerCase()
  return PRESET_TRACKS.some((t) => t.id === id) ? id : ''
}

export function isPresetAudioUrl(url) {
  return Boolean(getPresetTrackId(url))
}

let presetAudioCtx = null
let presetMasterGain = null
let presetTimerId = null
let presetActiveTrackId = ''
let presetCurrentVolume = 0.6

const TRACK_PROGRESSIONS = {
  'piano-morning': {
    bpm: 72,
    wave: 'triangle',
    cutoff: 1250,
    attack: 0.04,
    release: 1.9,
    gain: 0.14,
    chords: [
      [261.63, 329.63, 392.0, 523.25], // C
      [246.94, 293.66, 392.0, 493.88], // G/B
      [220.0, 261.63, 329.63, 392.0],  // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
    ],
  },
  'acoustic-breeze': {
    bpm: 84,
    wave: 'triangle',
    cutoff: 1500,
    attack: 0.025,
    release: 1.35,
    gain: 0.13,
    chords: [
      [196.0, 246.94, 293.66, 392.0],  // G
      [146.83, 220.0, 293.66, 369.99], // D
      [164.81, 246.94, 293.66, 392.0], // Em7
      [130.81, 196.0, 246.94, 329.63], // Cadd9/maj7
    ],
  },
  'lofi-rain': {
    bpm: 64,
    wave: 'sine',
    cutoff: 760,
    attack: 0.08,
    release: 2.3,
    gain: 0.18,
    chords: [
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [164.81, 196.0, 246.94, 293.66], // Em7
      [146.83, 174.61, 220.0, 261.63], // Dm7
      [130.81, 164.81, 196.0, 246.94], // Cmaj7
    ],
  },
  'musicbox-dream': {
    bpm: 92,
    wave: 'sine',
    cutoff: 2400,
    attack: 0.015,
    release: 1.6,
    gain: 0.11,
    chords: [
      [523.25, 659.25, 783.99, 1046.5], // C high
      [493.88, 587.33, 783.99, 987.77], // G/B
      [440.0, 523.25, 659.25, 783.99],  // Am7
      [349.23, 440.0, 523.25, 659.25],  // Fmaj7
    ],
  },
  'ambient-warm': {
    bpm: 42,
    wave: 'sine',
    cutoff: 680,
    attack: 0.85,
    release: 3.4,
    gain: 0.15,
    pad: true,
    chords: [
      [130.81, 196.0, 246.94, 329.63],
      [146.83, 220.0, 261.63, 329.63],
      [164.81, 246.94, 293.66, 392.0],
      [174.61, 261.63, 329.63, 392.0],
    ],
  },
}

function stopPresetTrack() {
  if (presetTimerId) {
    clearInterval(presetTimerId)
    presetTimerId = null
  }
  presetActiveTrackId = ''
  if (presetMasterGain && presetAudioCtx) {
    try {
      const now = presetAudioCtx.currentTime
      presetMasterGain.gain.cancelScheduledValues(now)
      presetMasterGain.gain.setTargetAtTime(0.0001, now, 0.12)
    } catch { /* ignore */ }
  }
}

function setPresetTrackVolume(vol = 0.6) {
  presetCurrentVolume = Math.max(0, Math.min(1, Number(vol) || 0))
  if (presetMasterGain && presetAudioCtx && presetActiveTrackId) {
    try {
      presetMasterGain.gain.setTargetAtTime(presetCurrentVolume * 0.85, presetAudioCtx.currentTime, 0.08)
    } catch { /* ignore */ }
  }
}

function ensurePresetAudioCtx() {
  if (typeof window === 'undefined') return null
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) return null
  if (!presetAudioCtx) {
    presetAudioCtx = new AudioCtx()
    presetMasterGain = presetAudioCtx.createGain()
    presetMasterGain.gain.value = 0.0001
    presetMasterGain.connect(presetAudioCtx.destination)
  }
  return presetAudioCtx
}

function unlockPresetAudio() {
  const ctx = ensurePresetAudioCtx()
  if (!ctx) return false
  try {
    if (ctx.state === 'suspended') {
      const p = ctx.resume()
      if (p && typeof p.catch === 'function') p.catch(() => {})
    }
    const buffer = ctx.createBuffer(1, 1, 22050)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.connect(ctx.destination)
    src.start(0)
    return true
  } catch {
    return false
  }
}

async function playPresetTrack(trackIdOrUrl, { volume = 0.6 } = {}) {
  const id = getPresetTrackId(trackIdOrUrl) || (TRACK_PROGRESSIONS[trackIdOrUrl] ? trackIdOrUrl : '')
  if (!id || typeof window === 'undefined') return false
  const ctx = ensurePresetAudioCtx()
  if (!ctx) return false

  if (ctx.state === 'suspended') {
    const resumePromise = ctx.resume()
    if (resumePromise && typeof resumePromise.then === 'function') {
      await resumePromise.catch(() => {})
    }
  }

  stopPresetTrack()
  presetActiveTrackId = id
  presetCurrentVolume = Math.max(0, Math.min(1, Number(volume) || 0.6))
  const cfg = TRACK_PROGRESSIONS[id]
  const now = presetAudioCtx.currentTime
  presetMasterGain.gain.cancelScheduledValues(now)
  presetMasterGain.gain.setTargetAtTime(presetCurrentVolume * 0.85, now, 0.12)

  let chordIdx = 0
  let stepIdx = 0
  const beatMs = Math.round((60 / cfg.bpm) * 1000)

  const triggerNote = (freq, startOffset, duration, noteGain = cfg.gain) => {
    if (!presetAudioCtx || !presetMasterGain || presetActiveTrackId !== id) return
    const osc = presetAudioCtx.createOscillator()
    const filter = presetAudioCtx.createBiquadFilter()
    const env = presetAudioCtx.createGain()
    osc.type = cfg.wave
    osc.frequency.value = freq
    filter.type = 'lowpass'
    filter.frequency.value = cfg.cutoff
    filter.Q.value = 0.7
    const t0 = presetAudioCtx.currentTime + startOffset
    env.gain.setValueAtTime(0.0001, t0)
    env.gain.linearRampToValueAtTime(noteGain, t0 + cfg.attack)
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + cfg.attack + duration)
    osc.connect(filter)
    filter.connect(env)
    env.connect(presetMasterGain)
    osc.start(t0)
    osc.stop(t0 + cfg.attack + duration + 0.08)
  }

  const tick = () => {
    if (presetActiveTrackId !== id || !presetAudioCtx) return
    const chord = cfg.chords[chordIdx % cfg.chords.length]
    if (cfg.pad) {
      chord.forEach((f, i) => triggerNote(f, i * 0.06, cfg.release, cfg.gain * 0.45))
      chordIdx++
    } else {
      const freq = chord[stepIdx % chord.length]
      triggerNote(freq, 0, cfg.release, stepIdx === 0 ? cfg.gain : cfg.gain * 0.72)
      if (stepIdx === 0) triggerNote(chord[0] / 2, 0.01, cfg.release * 1.2, cfg.gain * 0.42)
      stepIdx++
      if (stepIdx >= chord.length) {
        stepIdx = 0
        chordIdx++
      }
    }
  }

  tick()
  presetTimerId = setInterval(tick, cfg.pad ? beatMs * 2 : beatMs)
  return true
}

function getActivePresetTrackId() {
  return presetActiveTrackId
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
    PRESET_TRACKS,
    ALBUM_TEXT_SIZES,
    ALBUM_FONT_STYLES,
    MOOD_PRESETS,
    getPresetTrackId,
    isPresetAudioUrl,
    unlockPresetAudio,
    playPresetTrack,
    stopPresetTrack,
    setPresetTrackVolume,
    getActivePresetTrackId,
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
