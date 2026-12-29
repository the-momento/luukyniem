// Hiệu ứng chiều sâu 2.5D (Parallax Gyroscope) và Không gian âm thanh động
// (Crossfade Deck A/B cho URL + tái sử dụng themes.js cho nhạc preset://).

import { sanitizeUrl } from '../../core/dom.js'

const GYRO_STORAGE_KEY = 'lkn_tiktok_gyro'
const MUTED_STORAGE_KEY = 'lkn_tiktok_muted'

const MAX_TILT_DEG = 18
const MAIN_SHIFT_PX = 8
const BG_SHIFT_PX = 14
const LERP_FACTOR = 0.08
const TARGET_VOLUME = 0.55
const URL_CROSSFADE_MS = 600
const PRESET_FADE_OUT_MS = 250
const PRESET_FADE_IN_MS = 400

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val))
}

function readStorageFlag(key, fallback = false) {
  try {
    const val = localStorage.getItem(key)
    if (val === '1' || val === 'true') return true
    if (val === '0' || val === 'false') return false
  } catch {
    // ignore storage access issues
  }
  return fallback
}

function writeStorageFlag(key, value) {
  try {
    localStorage.setItem(key, value ? '1' : '0')
  } catch {
    // ignore storage access issues
  }
}

function isSafeHttpOrRelUrl(rawUrl) {
  const cleaned = sanitizeUrl(String(rawUrl || '').trim())
  if (!cleaned) return ''
  return /^(https:\/\/|\.\/)/i.test(cleaned) ? cleaned : ''
}

function createAudioDeck() {
  const el = document.createElement('audio')
  el.loop = true
  el.preload = 'auto'
  el.setAttribute('playsinline', '')
  el.volume = 0
  return el
}

/**
 * Tạo bộ điều khiển hiệu ứng 2.5D và âm thanh riêng cho trình xem TikTok.
 * @param {object} options
 * @param {object} [options.context] - AppContext để tái sử dụng feature `themes`
 * @param {() => HTMLElement | null} options.getActiveSlide
 * @param {(state: { enabled: boolean, supported: boolean }) => void} [options.onGyroChange]
 * @param {(state: { muted: boolean, playing: boolean, blocked: boolean, hasTrack: boolean, trackName: string }) => void} [options.onAudioChange]
 * @param {(msg: string) => void} [options.onNotify]
 */
export function createEffectsController({
  context,
  getActiveSlide,
  onGyroChange,
  onAudioChange,
  onNotify,
}) {
  const themes = context?.getFeature?.('themes') || null
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  let destroyed = false
  let isPausedForZoom = false
  let isTabHidden = typeof document !== 'undefined' ? document.hidden : false

  // --- 1. Trạng thái Parallax Gyroscope 2.5D ---
  const gyroSupported =
    typeof window !== 'undefined' && 'DeviceOrientationEvent' in window && !reducedMotion
  const needsIosPermission =
    typeof DeviceOrientationEvent !== 'undefined' &&
    typeof DeviceOrientationEvent.requestPermission === 'function'

  let gyroEnabled = false
  let gyroListening = false
  let baseBeta = null
  let baseGamma = null
  let targetX = 0
  let targetY = 0
  let curX = 0
  let curY = 0
  let gyroRaf = 0
  let lastGyroSlide = null

  function emitGyro() {
    if (typeof onGyroChange === 'function') {
      onGyroChange({ enabled: gyroEnabled, supported: gyroSupported })
    }
  }

  function applyParallaxVars(slide, nx, ny) {
    if (!slide) return
    const mx = nx * MAIN_SHIFT_PX
    const my = ny * MAIN_SHIFT_PX
    const bx = -nx * BG_SHIFT_PX
    const by = -ny * BG_SHIFT_PX
    slide.style.setProperty('--ttv-px', `${mx.toFixed(2)}px`)
    slide.style.setProperty('--ttv-py', `${my.toFixed(2)}px`)
    slide.style.setProperty('--ttv-bg-px', `${bx.toFixed(2)}px`)
    slide.style.setProperty('--ttv-bg-py', `${by.toFixed(2)}px`)
  }

  function resetSlideOffset(slide = lastGyroSlide) {
    if (!slide) return
    slide.style.setProperty('--ttv-px', '0px')
    slide.style.setProperty('--ttv-py', '0px')
    slide.style.setProperty('--ttv-bg-px', '0px')
    slide.style.setProperty('--ttv-bg-py', '0px')
  }

  function stopGyroLoop() {
    if (gyroRaf) {
      cancelAnimationFrame(gyroRaf)
      gyroRaf = 0
    }
  }

  function stepGyro() {
    if (destroyed || !gyroEnabled || isTabHidden || isPausedForZoom) {
      gyroRaf = 0
      return
    }
    curX += (targetX - curX) * LERP_FACTOR
    curY += (targetY - curY) * LERP_FACTOR

    const active = getActiveSlide?.() || null
    if (lastGyroSlide && lastGyroSlide !== active) {
      resetSlideOffset(lastGyroSlide)
    }
    lastGyroSlide = active
    applyParallaxVars(active, curX, curY)

    gyroRaf = requestAnimationFrame(stepGyro)
  }

  function ensureGyroLoop() {
    if (!gyroRaf && gyroEnabled && !destroyed && !isTabHidden && !isPausedForZoom) {
      gyroRaf = requestAnimationFrame(stepGyro)
    }
  }

  function onDeviceOrientation(e) {
    if (destroyed || !gyroEnabled || isTabHidden || isPausedForZoom) return
    if (typeof e.gamma !== 'number' || typeof e.beta !== 'number') return
    if (baseGamma === null || baseBeta === null) {
      baseGamma = e.gamma
      baseBeta = e.beta
    }
    const dGamma = clamp(e.gamma - baseGamma, -MAX_TILT_DEG, MAX_TILT_DEG)
    const dBeta = clamp(e.beta - baseBeta, -MAX_TILT_DEG, MAX_TILT_DEG)
    targetX = dGamma / MAX_TILT_DEG
    targetY = dBeta / MAX_TILT_DEG
    ensureGyroLoop()
  }

  function attachGyroListener() {
    if (gyroListening || !gyroSupported) return
    baseBeta = null
    baseGamma = null
    window.addEventListener('deviceorientation', onDeviceOrientation, { passive: true })
    gyroListening = true
    ensureGyroLoop()
  }

  function detachGyroListener() {
    if (!gyroListening) return
    window.removeEventListener('deviceorientation', onDeviceOrientation)
    gyroListening = false
    stopGyroLoop()
    targetX = 0
    targetY = 0
    curX = 0
    curY = 0
    resetSlideOffset(lastGyroSlide)
    lastGyroSlide = null
  }

  async function toggleGyro() {
    if (!gyroSupported) {
      onNotify?.(
        reducedMotion
          ? 'Thiết bị đang bật chế độ giảm chuyển động.'
          : 'Thiết bị hoặc trình duyệt không hỗ trợ cảm biến nghiêng.',
      )
      return { enabled: false }
    }

    if (gyroEnabled) {
      gyroEnabled = false
      writeStorageFlag(GYRO_STORAGE_KEY, false)
      detachGyroListener()
      emitGyro()
      return { enabled: false }
    }

    // Trên iOS 13+, BẮT BUỘC gọi requestPermission() trực tiếp trong sự kiện click
    if (needsIosPermission) {
      try {
        const res = await DeviceOrientationEvent.requestPermission()
        if (res !== 'granted') {
          onNotify?.('Bạn chưa cấp quyền cảm biến chuyển động cho hiệu ứng 3D.')
          emitGyro()
          return { enabled: false, denied: true }
        }
      } catch {
        onNotify?.('Không thể xin quyền cảm biến chuyển động trên Safari.')
        emitGyro()
        return { enabled: false, error: true }
      }
    }

    gyroEnabled = true
    writeStorageFlag(GYRO_STORAGE_KEY, true)
    attachGyroListener()
    emitGyro()
    onNotify?.('Đã bật hiệu ứng chiều sâu 2.5D.')
    return { enabled: true }
  }

  // Nếu không phải iOS cần xin quyền lại mỗi lần và người dùng đã bật trước đó thì tự kích hoạt
  if (gyroSupported && !needsIosPermission && readStorageFlag(GYRO_STORAGE_KEY, false)) {
    gyroEnabled = true
    attachGyroListener()
  }

  // --- 2. Trạng thái Không gian âm thanh động (Dynamic Soundscape) ---
  const decks = [createAudioDeck(), createAudioDeck()]
  let activeDeckIdx = 0
  let muted = readStorageFlag(MUTED_STORAGE_KEY, false)
  let playing = false
  let autoplayBlocked = false
  let currentTrack = { kind: 'none', url: '', name: '' }
  let audioFadeRaf = 0
  let presetSwitchTimer = 0
  let globalSnapshot = null
  let tiktokStartedPreset = false

  function emitAudio() {
    if (typeof onAudioChange === 'function') {
      onAudioChange({
        muted,
        playing,
        blocked: autoplayBlocked,
        hasTrack: currentTrack.kind !== 'none',
        trackName: currentTrack.name,
      })
    }
  }

  function cancelAudioTransitions() {
    if (audioFadeRaf) {
      cancelAnimationFrame(audioFadeRaf)
      audioFadeRaf = 0
    }
    if (presetSwitchTimer) {
      clearTimeout(presetSwitchTimer)
      presetSwitchTimer = 0
    }
  }

  function rampValue(durationMs, onStep, onDone) {
    cancelAudioTransitions()
    if (durationMs <= 0 || reducedMotion) {
      onStep(1)
      onDone?.()
      return
    }
    const start = performance.now()
    const tick = (now) => {
      if (destroyed) {
        audioFadeRaf = 0
        return
      }
      const t = clamp((now - start) / durationMs, 0, 1)
      const eased = 1 - Math.pow(1 - t, 3)
      onStep(eased)
      if (t < 1) {
        audioFadeRaf = requestAnimationFrame(tick)
      } else {
        audioFadeRaf = 0
        onDone?.()
      }
    }
    audioFadeRaf = requestAnimationFrame(tick)
  }

  function captureAndPauseGlobalAudio() {
    if (globalSnapshot) return
    const bgEl = document.getElementById('bg-audio')
    const activePresetId =
      typeof themes?.getActivePresetTrackId === 'function' ? themes.getActivePresetTrackId() : ''

    globalSnapshot = {
      bgWasPlaying: Boolean(bgEl && !bgEl.paused),
      bgTime: bgEl ? Number(bgEl.currentTime || 0) : 0,
      bgVolume: bgEl ? Number(bgEl.volume ?? 0.6) : 0.6,
      presetId: activePresetId || '',
    }

    if (bgEl && !bgEl.paused) {
      try {
        bgEl.pause()
      } catch {
        // ignore
      }
    }
    if (activePresetId && typeof themes?.stopPresetTrack === 'function') {
      try {
        themes.stopPresetTrack()
      } catch {
        // ignore
      }
    }
  }

  function restoreGlobalAudio() {
    const snap = globalSnapshot
    globalSnapshot = null

    cancelAudioTransitions()
    for (const d of decks) {
      try {
        d.pause()
        d.removeAttribute('src')
        d.load()
        d.volume = 0
      } catch {
        // ignore
      }
    }
    if (tiktokStartedPreset && typeof themes?.stopPresetTrack === 'function') {
      try {
        themes.stopPresetTrack()
      } catch {
        // ignore
      }
      tiktokStartedPreset = false
    }

    if (!snap) return
    const bgEl = document.getElementById('bg-audio')
    if (snap.presetId && typeof themes?.playPresetTrack === 'function') {
      themes.playPresetTrack(snap.presetId, { volume: snap.bgVolume }).catch(() => {})
      return
    }
    if (snap.bgWasPlaying && bgEl && bgEl.src) {
      try {
        bgEl.volume = clamp(snap.bgVolume, 0, 1)
        if (Number.isFinite(snap.bgTime) && snap.bgTime > 0) {
          bgEl.currentTime = snap.bgTime
        }
        bgEl.play().catch(() => {})
      } catch {
        // ignore
      }
    }
  }

  function parseAlbumTrack(audioMedia) {
    if (!audioMedia || typeof audioMedia !== 'object') {
      return { kind: 'none', url: '', name: '' }
    }
    const rawUrl = String(audioMedia.url || '').trim()
    const name = String(audioMedia.name || 'Nhạc nền').trim()
    if (!rawUrl) return { kind: 'none', url: '', name: '' }
    if (themes?.isPresetAudioUrl?.(rawUrl)) {
      return { kind: 'preset', url: rawUrl, name }
    }
    const safeUrl = isSafeHttpOrRelUrl(rawUrl)
    if (safeUrl) {
      return { kind: 'url', url: safeUrl, name }
    }
    return { kind: 'none', url: '', name: '' }
  }

  function fadeOutCurrentToSilence(durationMs = 400, onDone) {
    const curDeck = decks[activeDeckIdx]
    const deckStartVol = curDeck.paused ? 0 : curDeck.volume
    const hadPreset = tiktokStartedPreset && Boolean(themes?.getActivePresetTrackId?.())
    if (deckStartVol <= 0.001 && !hadPreset) {
      playing = false
      emitAudio()
      onDone?.()
      return
    }
    rampValue(
      durationMs,
      (t) => {
        if (deckStartVol > 0.001) curDeck.volume = deckStartVol * (1 - t)
        if (hadPreset) themes?.setPresetTrackVolume?.(TARGET_VOLUME * (1 - t))
      },
      () => {
        curDeck.pause()
        curDeck.volume = 0
        if (hadPreset) {
          themes?.stopPresetTrack?.()
          tiktokStartedPreset = false
        }
        playing = false
        emitAudio()
        onDone?.()
      },
    )
  }

  function crossfadeToUrl(nextTrack) {
    const oldDeck = decks[activeDeckIdx]
    const nextIdx = activeDeckIdx === 0 ? 1 : 0
    const newDeck = decks[nextIdx]
    const oldStartVol = oldDeck.paused ? 0 : oldDeck.volume
    const hadPreset = tiktokStartedPreset && Boolean(themes?.getActivePresetTrackId?.())

    try {
      newDeck.src = nextTrack.url
      newDeck.currentTime = 0
      newDeck.volume = 0
    } catch {
      return
    }

    const playPromise = newDeck.play()
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          if (destroyed || currentTrack.url !== nextTrack.url) {
            newDeck.pause()
            return
          }
          activeDeckIdx = nextIdx
          autoplayBlocked = false
          playing = true
          emitAudio()
          rampValue(
            URL_CROSSFADE_MS,
            (t) => {
              newDeck.volume = TARGET_VOLUME * t
              if (oldStartVol > 0.001) oldDeck.volume = oldStartVol * (1 - t)
              if (hadPreset) themes?.setPresetTrackVolume?.(TARGET_VOLUME * (1 - t))
            },
            () => {
              oldDeck.pause()
              oldDeck.volume = 0
              if (hadPreset) {
                themes?.stopPresetTrack?.()
                tiktokStartedPreset = false
              }
            },
          )
        })
        .catch(() => {
          autoplayBlocked = true
          playing = false
          emitAudio()
        })
    }
  }

  function switchToPreset(nextTrack) {
    if (typeof themes?.playPresetTrack !== 'function') return
    const curDeck = decks[activeDeckIdx]
    const deckStartVol = curDeck.paused ? 0 : curDeck.volume
    const hadPreset = tiktokStartedPreset && Boolean(themes?.getActivePresetTrackId?.())

    const startNextPreset = () => {
      if (destroyed || muted || currentTrack.url !== nextTrack.url) return
      themes
        .playPresetTrack(nextTrack.url, { volume: 0.02 })
        .then((ok) => {
          if (!ok || destroyed || muted || currentTrack.url !== nextTrack.url) {
            if (!ok) {
              autoplayBlocked = true
              playing = false
              emitAudio()
            }
            return
          }
          tiktokStartedPreset = true
          autoplayBlocked = false
          playing = true
          emitAudio()
          rampValue(PRESET_FADE_IN_MS, (t) => {
            themes.setPresetTrackVolume?.(TARGET_VOLUME * t)
          })
        })
        .catch(() => {
          autoplayBlocked = true
          playing = false
          emitAudio()
        })
    }

    if (deckStartVol > 0.001 || hadPreset) {
      rampValue(
        PRESET_FADE_OUT_MS,
        (t) => {
          if (deckStartVol > 0.001) curDeck.volume = deckStartVol * (1 - t)
          if (hadPreset) themes?.setPresetTrackVolume?.(TARGET_VOLUME * (1 - t))
        },
        () => {
          curDeck.pause()
          curDeck.volume = 0
          if (hadPreset) themes?.stopPresetTrack?.()
          startNextPreset()
        },
      )
    } else {
      startNextPreset()
    }
  }

  function setAlbumAudio(audioMedia) {
    if (destroyed) return
    const nextTrack = parseAlbumTrack(audioMedia)
    const isSame =
      nextTrack.kind === currentTrack.kind && nextTrack.url === currentTrack.url
    if (isSame && (playing || muted || nextTrack.kind === 'none')) {
      return
    }
    currentTrack = nextTrack
    autoplayBlocked = false

    if (nextTrack.kind === 'none') {
      fadeOutCurrentToSilence(400)
      return
    }

    if (muted || isTabHidden) {
      playing = false
      emitAudio()
      return
    }

    if (nextTrack.kind === 'url') {
      crossfadeToUrl(nextTrack)
    } else if (nextTrack.kind === 'preset') {
      switchToPreset(nextTrack)
    }
  }

  function toggleMute() {
    muted = !muted
    writeStorageFlag(MUTED_STORAGE_KEY, muted)
    if (muted) {
      fadeOutCurrentToSilence(180)
      onNotify?.('Đã tắt tiếng.')
      return { muted }
    }
    autoplayBlocked = false
    if (currentTrack.kind === 'url') {
      crossfadeToUrl(currentTrack)
    } else if (currentTrack.kind === 'preset') {
      switchToPreset(currentTrack)
    } else {
      emitAudio()
    }
    onNotify?.('Đã bật âm thanh.')
    return { muted }
  }

  function setPausedForZoom(zoomed) {
    isPausedForZoom = Boolean(zoomed)
    if (isPausedForZoom) {
      stopGyroLoop()
      resetSlideOffset(lastGyroSlide)
      targetX = 0
      targetY = 0
      curX = 0
      curY = 0
    } else if (gyroEnabled) {
      baseBeta = null
      baseGamma = null
      ensureGyroLoop()
    }
  }

  function onVisibilityChange() {
    isTabHidden = document.hidden
    if (isTabHidden) {
      stopGyroLoop()
      if (playing) {
        const curDeck = decks[activeDeckIdx]
        if (!curDeck.paused) curDeck.pause()
        if (tiktokStartedPreset) themes?.stopPresetTrack?.()
      }
      return
    }
    if (gyroEnabled && !isPausedForZoom) {
      baseBeta = null
      baseGamma = null
      ensureGyroLoop()
    }
    if (!muted && currentTrack.kind !== 'none' && !destroyed) {
      if (currentTrack.kind === 'url') crossfadeToUrl(currentTrack)
      else if (currentTrack.kind === 'preset') switchToPreset(currentTrack)
    }
  }

  document.addEventListener('visibilitychange', onVisibilityChange)
  captureAndPauseGlobalAudio()
  emitGyro()
  emitAudio()

  return {
    get gyroEnabled() {
      return gyroEnabled
    },
    get gyroSupported() {
      return gyroSupported
    },
    get muted() {
      return muted
    },
    get playing() {
      return playing
    },
    get autoplayBlocked() {
      return autoplayBlocked
    },
    toggleGyro,
    toggleMute,
    setAlbumAudio,
    setPausedForZoom,
    resetSlideOffset,
    destroy() {
      destroyed = true
      document.removeEventListener('visibilitychange', onVisibilityChange)
      detachGyroListener()
      restoreGlobalAudio()
    },
  }
}
