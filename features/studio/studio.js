// ES Module feature: studio (Đăng & Sửa album kỷ niệm, hỗ trợ chọn Public / Riêng tư mã hóa AES-GCM).
import { sanitizeImage } from '../../core/crypto.js'
import { escapeHtml, sanitizeUrl } from '../../core/dom.js'
import { enforceActionGuard } from '../../core/guard.js'
import {
  captureVideoPoster,
  getAlbumExcerpt,
  getMediaPosterSrc,
  inferMediaType,
  isVideoLikeType,
  parseExternalVideoUrl,
} from '../../core/media.js'

const MAX_STUDIO_VIDEO_BYTES = 25 * 1024 * 1024
const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime'])

function resolveStudioFileKind(file) {
  const mime = String(file?.type || '').trim().toLowerCase()
  const name = String(file?.name || '').trim().toLowerCase()
  if (mime.startsWith('image/')) return { kind: 'image', mime: mime || 'image/jpeg' }
  if (ALLOWED_VIDEO_MIMES.has(mime)) return { kind: 'video', mime }
  if (/\.(mp4|m4v)$/.test(name)) return { kind: 'video', mime: 'video/mp4' }
  if (/\.webm$/.test(name)) return { kind: 'video', mime: 'video/webm' }
  if (/\.mov$/.test(name)) return { kind: 'video', mime: 'video/quicktime' }
  return null
}

export function init(context) {
  const MemoryStore = context.storage
  const get = (name) => context.getFeature(name) || {}
  const st = new Proxy({}, {
    get(_, k) {
      const s = context.getService('appState')
      return s ? s[k] : undefined
    },
  })
  const CATEGORY_MAP = new Proxy({}, { get: (_, k) => (get('projects').CATEGORY_MAP || {})[k] })
  const IMAGES = new Proxy({}, { get: (_, k) => (get('projects').IMAGES || {})[k] })
  const PALETTES = new Proxy([], { get: (_, k) => { const a = get('projects').PALETTES || []; const v = a[k]; return typeof v === 'function' ? v.bind(a) : v } })
  const lettering = (t) => context.callFeature('letters', 'lettering', (x) => escapeHtml(x), t)
  const getMemberById = (id) => st.getMemberById(id)
  const getMemberDisplay = (id) => st.getMemberDisplay(id)
  const getScopeMembersLinked = (sc, id) => get('circle').getScopeMembersLinked?.(sc, id) || []
  const grid = '<svg width="17" height="17" viewBox="0 0 17 17" fill="currentColor" aria-hidden="true"><path d="M0 0h7v7H0zM10 0h7v7h-7zM0 10h7v7H0zM10 10h7v7h-7z"/></svg>'
  const jump = '<span class="up"></span>'

// Upload & Manage Studio (#post and #edit/<id>) with ownership, sharing consent, and shared photo reuse.

let studioState = {
  mode: 'create', // 'create' | 'append' | 'edit'
  editingId: null,
  photos: [], // [{ src, caption, alt, credit }]
  coverIndex: 0,
  category: 'couple',
  paletteIndex: 1,
  shareMode: 'linked',
  allowedMembers: [],
  allowPhotoReuse: true,
  mediaVisibility: 'public',
  showSharedPicker: false,
  title: '',
  date: new Date().toISOString().slice(0, 10),
  location: '',
  people: '',
  lead: '',
  story: '',
  quote: '',
  audioUrl: '',
  audioName: '',
  particleType: '',
  unlockAt: '',
  unlockHint: '',
  customizeTab: 'mood', // 'mood' | 'style' | 'media' | 'capsule'
  mood: '',
  textSize: 'md',
  fontStyle: 'editorial',
  bgOverlay: 48,
  bgBlur: 0,
  targetAlbumId: '',
  status: '',
  advancedOpen: false,
  mobileView: 'edit',
}

function parseStudioStyleCfg(raw = '') {
  const out = { mood: '', textSize: 'md', fontStyle: 'editorial', bgOverlay: 48, bgBlur: 0 }
  const str = String(raw || '').trim()
  if (!str) return out
  for (const part of str.slice(0, 120).split('|')) {
    const idx = part.indexOf(':')
    if (idx <= 0) continue
    const k = part.slice(0, idx).trim()
    const v = part.slice(idx + 1).trim()
    if (k === 'm' && ['romance', 'nostalgia', 'summer', 'minimal', 'midnight'].includes(v)) out.mood = v
    else if (k === 's' && ['sm', 'md', 'lg'].includes(v)) out.textSize = v
    else if (k === 'f' && ['editorial', 'modern', 'hand'].includes(v)) out.fontStyle = v
    else if (k === 'o' && Number.isFinite(Number(v))) out.bgOverlay = Math.max(0, Math.min(85, Math.round(Number(v))))
    else if (k === 'b' && Number.isFinite(Number(v))) out.bgBlur = Math.max(0, Math.min(16, Math.round(Number(v))))
  }
  return out
}

function isoToLocalDatetimeValue(raw) {
  const s = String(raw || '').trim()
  if (!s) return ''
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return s
  const ms = Date.parse(s)
  if (!Number.isFinite(ms)) return ''
  const d = new Date(ms)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function formatUnlockPreview(raw) {
  const ms = Date.parse(String(raw || '').trim())
  if (!Number.isFinite(ms)) return ''
  const d = new Date(ms)
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function resetStudioCreate(defaultCat = 'couple') {
  const myOwned = st.allAlbums.filter((a) => a.ownerId === st.activeMemberId)
  const isSolo = defaultCat === 'solo'
  const userPrefPrivacy = context.getFeature('auth')?.getSession?.()?.defaultPrivacy
  const defaultShare = ['private', 'linked', 'selected'].includes(userPrefPrivacy) ? userPrefPrivacy : 'linked'
  studioState = {
    mode: 'create',
    editingId: null,
    photos: [],
    coverIndex: 0,
    category: defaultCat,
    paletteIndex: 3,
    shareMode: isSolo ? 'private' : defaultShare,
    allowedMembers: [],
    allowPhotoReuse: !isSolo,
    mediaVisibility: isSolo ? 'encrypted' : 'public',
    showSharedPicker: false,
    title: '',
    date: new Date().toISOString().slice(0, 10),
    location: '',
    people: '',
    lead: '',
    story: '',
    quote: '',
    audioUrl: '',
    audioName: '',
    particleType: '',
    unlockAt: '',
    unlockHint: '',
    customizeTab: 'mood',
    mood: '',
    textSize: 'md',
    fontStyle: 'editorial',
    bgOverlay: 48,
    bgBlur: 0,
    targetAlbumId: myOwned[0]?.id || '',
    status: '',
    advancedOpen: false,
    mobileView: 'edit',
  }
}

function loadAlbumIntoStudio(album) {
  const paletteIdx = Math.max(
    0,
    PALETTES.findIndex((pl) => pl.surface.toLowerCase() === String(album.surface || '').toLowerCase()),
  )
  const rawGallery = Array.isArray(album.gallery) ? album.gallery : []
  const gallery = rawGallery.length
    ? rawGallery.map((g) => {
        const type = inferMediaType(g)
        const remote =
          g.remoteSrc ||
          (typeof g.src === 'string' && !g.src.startsWith('blob:') ? g.src : '') ||
          g.media?.url ||
          ''
        const posterRemote =
          g.posterRemote ||
          (typeof g.poster === 'string' && !g.poster.startsWith('blob:') ? g.poster : '') ||
          ''
        return {
          type,
          src: remote,
          remoteSrc: remote,
          previewSrc: g.previewSrc || g.src || g.media?.url || '',
          poster: posterRemote,
          posterRemote,
          posterPreview: g.posterPreview || g.poster || getMediaPosterSrc(g) || '',
          caption: g.caption || '',
          alt: g.alt || g.caption || '',
          credit: g.credit || '',
          media: g.media || null,
        }
      })
    : album.cover || album.coverMedia?.url
      ? [
          {
            type: 'image',
            src:
              (typeof album.cover === 'string' && !album.cover.startsWith('blob:')
                ? album.cover
                : '') ||
              album.coverMedia?.url ||
              '',
            remoteSrc:
              (typeof album.cover === 'string' && !album.cover.startsWith('blob:')
                ? album.cover
                : '') ||
              album.coverMedia?.url ||
              '',
            previewSrc: album.cover || album.coverMedia?.url || '',
            poster: '',
            posterRemote: '',
            posterPreview: '',
            caption: album.title,
            alt: album.alt || album.title,
            credit: '',
            media: album.coverMedia || null,
          },
        ]
      : []
  const coverIdx = Math.max(
    0,
    gallery.findIndex(
      (g) =>
        (album.cover && (g.previewSrc === album.cover || g.src === album.cover || g.poster === album.cover)),
    ),
  )

  studioState = {
    mode: 'edit',
    editingId: album.id,
    photos: gallery,
    coverIndex: coverIdx,
    category: album.category || 'family',
    paletteIndex: paletteIdx,
    shareMode: album.shareMode || 'linked',
    allowedMembers: Array.isArray(album.allowedMembers) ? [...album.allowedMembers] : [],
    allowPhotoReuse: album.allowPhotoReuse !== false,
    mediaVisibility: album.mediaVisibility || (album.category === 'solo' ? 'encrypted' : 'public'),
    showSharedPicker: false,
    title: album.title || '',
    date: album.date || new Date().toISOString().slice(0, 10),
    location: album.location || '',
    people: album.people || '',
    lead: album.lead || '',
    story: album.story || '',
    quote: album.quote || '',
    audioUrl: String(album.audioMedia?.url || ''),
    audioName: String(album.audioMedia?.name || ''),
    particleType: String(album.particleType || ''),
    unlockAt: isoToLocalDatetimeValue(album.unlockAt || album.audioMedia?.unlockAt || ''),
    unlockHint: String(album.unlockHint || album.audioMedia?.unlockHint || '').slice(0, 140),
    ...(() => {
      const cfg = parseStudioStyleCfg(album.audioMedia?.styleCfg || '')
      const moodRaw = String(album.mood ?? cfg.mood ?? '').trim().toLowerCase()
      const sizeRaw = String(album.textSize ?? cfg.textSize ?? 'md').trim().toLowerCase()
      const fontRaw = String(album.fontStyle ?? cfg.fontStyle ?? 'editorial').trim().toLowerCase()
      const ovNum = Number(album.bgOverlay ?? cfg.bgOverlay)
      const blNum = Number(album.bgBlur ?? cfg.bgBlur)
      return {
        customizeTab: 'mood',
        mood: ['romance', 'nostalgia', 'summer', 'minimal', 'midnight'].includes(moodRaw) ? moodRaw : '',
        textSize: ['sm', 'md', 'lg'].includes(sizeRaw) ? sizeRaw : 'md',
        fontStyle: ['editorial', 'modern', 'hand'].includes(fontRaw) ? fontRaw : 'editorial',
        bgOverlay: Number.isFinite(ovNum) ? Math.max(0, Math.min(85, Math.round(ovNum))) : 48,
        bgBlur: Number.isFinite(blNum) ? Math.max(0, Math.min(16, Math.round(blNum))) : 0,
      }
    })(),
    targetAlbumId: album.id,
    status: '',
    advancedOpen: true,
    mobileView: 'edit',
  }
}

function getReusableSharedPhotos() {
  const items = []
  for (const album of st.allAlbums) {
    if (album.ownerId === st.activeMemberId) continue
    if (album.allowPhotoReuse === false) continue
    if (!MemoryStore.canMemberAccessAlbum(album, st.activeMemberId, st.memberLinks)) continue
    const ownerName = getMemberDisplay(album.ownerId)
    const gallery =
      Array.isArray(album.gallery) && album.gallery.length
        ? album.gallery
        : [{ src: album.cover, caption: album.title }]
    for (const ph of gallery) {
      items.push({
        src: ph.src,
        caption: ph.caption || album.title,
        albumTitle: album.title,
        ownerName,
      })
    }
  }
  return items
}

function renderSharedPicker() {
  if (!studioState.showSharedPicker) return ''
  const sharedPhotos = getReusableSharedPhotos()
  if (!sharedPhotos.length) {
    return `<div class="shared-picker">
      <p class="studio-status">Chưa có ảnh nào từ người liên kết cho phép dùng lại.</p>
    </div>`
  }
  return `<div class="shared-picker">
    <div class="shared-picker-head">
      <span>Chọn ảnh được chủ sở hữu cho phép dùng chung</span>
      <button type="button" data-toggle-shared-picker>Đóng ×</button>
    </div>
    <div class="shared-picker-grid">
      ${sharedPhotos
        .map(
          (item, i) => `<button type="button" class="shared-pick-card" data-pick-shared="${i}">
            <img src="${escapeHtml(sanitizeUrl(item.src))}" alt="${escapeHtml(item.caption)}" />
            <span>${escapeHtml(item.ownerName)} · ${escapeHtml(item.albumTitle)}</span>
          </button>`,
        )
        .join('')}
    </div>
  </div>`
}

function studioPreviewHtml() {
  const palette = PALETTES[studioState.paletteIndex] || PALETTES[0] || {
    id: 'paper',
    name: 'Giấy ấm',
    surface: '#141210',
    color: '#fffdf4',
  }
  const activeItem = studioState.photos[studioState.coverIndex] || studioState.photos[0] || null
  const activeType = activeItem ? inferMediaType(activeItem) : 'image'
  const activeIsVideo = Boolean(activeItem && isVideoLikeType(activeType))
  const activePoster = activeItem ? getMediaPosterSrc(activeItem) : ''
  const hasRealMedia = Boolean(
    activeItem && (activeItem.previewSrc || activeItem.src || activePoster),
  )
  const hasTextContent = Boolean(
    String(studioState.title || '').trim() ||
      String(studioState.story || '').trim() ||
      String(studioState.lead || '').trim() ||
      String(studioState.quote || '').trim(),
  )
  const isTextCoverPreview = !hasRealMedia && hasTextContent
  const coverSrc = activeIsVideo
    ? activePoster || ''
    : activeItem?.previewSrc || activeItem?.src || './pic/anh2.jpg'
  const titleText = studioState.title.trim() || 'Tên kỷ niệm'
  const catLabel = CATEGORY_MAP[studioState.category] || 'Cặp đôi'
  const isSolo = studioState.category === 'solo'
  const shareLabel = isSolo
    ? 'Chỉ mình bạn'
    : studioState.shareMode === 'private'
      ? 'Chỉ mình tôi xem'
      : studioState.shareMode === 'selected'
        ? `Chọn vài người (${catLabel})`
        : `Mọi người trong ${catLabel}`
  const audioLabel = String(studioState.audioName || '').trim() || (String(studioState.audioUrl || '').trim() ? 'Nhạc nền' : '')
  const unlockLabel = studioState.unlockAt ? formatUnlockPreview(studioState.unlockAt) : ''
  const pvSize = ['sm', 'md', 'lg'].includes(studioState.textSize) ? studioState.textSize : 'md'
  const pvFont = ['editorial', 'modern', 'hand'].includes(studioState.fontStyle) ? studioState.fontStyle : 'editorial'
  const pvOverlay = Number.isFinite(Number(studioState.bgOverlay))
    ? Math.max(0, Math.min(85, Math.round(Number(studioState.bgOverlay))))
    : 48
  const pvBlur = Number.isFinite(Number(studioState.bgBlur))
    ? Math.max(0, Math.min(16, Math.round(Number(studioState.bgBlur))))
    : 0
  const moodList = Array.isArray(get('themes').MOOD_PRESETS) ? get('themes').MOOD_PRESETS : []
  const activeMoodDef = moodList.find((m) => m.id === studioState.mood)
  const previewLabel = activeMoodDef
    ? `Xem trước · ${activeMoodDef.name} (${palette.name || 'Mặc định'})`
    : isTextCoverPreview
      ? `Xem trước bìa Thư tay · ${palette.name || 'Mặc định'}`
      : `Xem trước bìa album · ${palette.name || 'Mặc định'}`
  const excerpt = getAlbumExcerpt(studioState, 110)
  const mediaWrapHtml = isTextCoverPreview
    ? `<div class="preview-img-wrap is-text-cover">
        <div class="preview-text-cover">
          <span class="preview-text-kicker">Thư tay · ${escapeHtml(catLabel)}</span>
          <strong class="preview-text-headline">${escapeHtml(titleText)}</strong>
          ${excerpt ? `<p class="preview-text-excerpt">${escapeHtml(excerpt)}</p>` : ''}
        </div>
        ${audioLabel ? `<span class="preview-audio-badge">♪ ${escapeHtml(audioLabel)}</span>` : ''}
      </div>`
    : activeIsVideo && !coverSrc
      ? `<div class="preview-img-wrap is-video-cover">
          <div class="preview-video-slate">
            <span class="preview-play-icon" aria-hidden="true">▶</span>
            <span>${activeType === 'embed' ? 'Video YouTube' : 'Video kỷ niệm'}</span>
          </div>
          ${audioLabel ? `<span class="preview-audio-badge">♪ ${escapeHtml(audioLabel)}</span>` : ''}
        </div>`
      : `<div class="preview-img-wrap">
          <img src="${escapeHtml(sanitizeUrl(coverSrc, './pic/anh2.jpg'))}" loading="eager" decoding="async" data-preview-cover-img alt="${hasRealMedia ? 'Xem trước ảnh bìa' : 'Ảnh mẫu minh họa xem trước'}" />
          ${activeIsVideo ? `<span class="preview-video-badge" aria-hidden="true">▶ ${activeType === 'embed' ? 'YouTube' : 'Video'}</span>` : ''}
          ${!hasRealMedia ? '<span class="preview-sample-badge">Ảnh mẫu minh họa · Hoặc viết chữ để đăng Thư tay</span>' : ''}
          ${audioLabel ? `<span class="preview-audio-badge">♪ ${escapeHtml(audioLabel)}</span>` : ''}
        </div>`
  return `<div class="preview-label"><span>${escapeHtml(previewLabel)}</span><span>${escapeHtml(shareLabel)}</span></div>
    <div class="live-preview" data-preview-palette="${escapeHtml(palette.id || '')}" data-text-size="${pvSize}" data-font-style="${pvFont}" style="--pv-surface: ${escapeHtml(palette.surface)}; --pv-color: ${escapeHtml(palette.color)}; --pv-overlay: ${(pvOverlay / 100).toFixed(2)}; --pv-blur: ${pvBlur}px">
      ${mediaWrapHtml}
      <div class="preview-title">${escapeHtml(titleText)}</div>
      <div class="preview-meta">
        <span>${escapeHtml(unlockLabel ? `${catLabel} · Mở ${unlockLabel}` : isTextCoverPreview ? `${catLabel} · Thư tay` : catLabel)}</span>
        <span>Xem album ↗</span>
      </div>
    </div>`
}

function renderUploadPhotosGrid() {
  if (!studioState.photos.length) return ''
  const total = studioState.photos.length
  return `<div class="upload-grid" data-upload-grid>
    ${studioState.photos
      .map((ph, idx) => {
        const type = inferMediaType(ph)
        const isVideo = isVideoLikeType(type)
        const posterSrc = getMediaPosterSrc(ph)
        const kindBadge = type === 'embed' ? 'YouTube' : type === 'video' ? (String(ph.src || '').startsWith('https://') && !ph.media ? 'Link video' : 'Video') : ''
        const mediaThumb = isVideo
          ? `<div class="upload-video-thumb">
              ${
                posterSrc
                  ? `<img src="${escapeHtml(sanitizeUrl(posterSrc))}" alt="${escapeHtml(ph.caption || `Video ${idx + 1}`)}" draggable="false" />`
                  : `<div class="upload-video-placeholder" aria-hidden="true"><span>▶</span></div>`
              }
              <span class="upload-video-badge" aria-hidden="true">▶ ${escapeHtml(kindBadge)}</span>
            </div>`
          : `<img src="${escapeHtml(sanitizeUrl(ph.previewSrc || ph.src))}" alt="${escapeHtml(ph.caption || `Ảnh ${idx + 1}`)}" draggable="false" />`
        return `<div class="upload-item${idx === studioState.coverIndex ? ' is-cover' : ''}${isVideo ? ' is-video' : ''}" draggable="true" data-photo-idx="${idx}">
          <div class="upload-item-head">
            <span class="upload-drag-handle" title="Kéo thả để đổi thứ tự" aria-hidden="true">⋮⋮ #${idx + 1}</span>
            ${
              total > 1
                ? `<div class="upload-reorder-bar">
                    <button type="button" class="upload-move-btn" data-move-photo="-1" data-photo-idx="${idx}" aria-label="Đưa mục ${idx + 1} lên trước" ${idx === 0 ? 'disabled' : ''}>←</button>
                    <button type="button" class="upload-move-btn" data-move-photo="1" data-photo-idx="${idx}" aria-label="Đưa mục ${idx + 1} ra sau" ${idx === total - 1 ? 'disabled' : ''}>→</button>
                  </div>`
                : ''
            }
          </div>
          ${mediaThumb}
          <input type="text" data-photo-cap="${idx}" value="${escapeHtml(ph.caption)}" placeholder="${isVideo ? 'Chú thích video…' : 'Chú thích ảnh…'}" maxlength="140" />
          ${ph.credit ? `<small class="photo-credit">Từ ${escapeHtml(ph.credit)}</small>` : ''}
          <div class="upload-item-btns">
            <button type="button" data-set-cover="${idx}">${idx === studioState.coverIndex ? 'Đang là bìa' : 'Đặt làm bìa'}</button>
            <button type="button" data-del-upload="${idx}">${isVideo ? 'Bỏ video' : 'Bỏ ảnh'}</button>
          </div>
        </div>`
      })
      .join('')}
  </div>`
}

function renderStudioPage() {
  const isEdit = studioState.mode === 'edit'
  const isAppend = studioState.mode === 'append'
  const active = getMemberById(st.activeMemberId)
  const isSolo = studioState.category === 'solo'
  const catLabel = CATEGORY_MAP[studioState.category] || 'Kỷ niệm'
  const scopedLinkedMembers = isSolo ? [] : getScopeMembersLinked(studioState.category, active.id)
  const myOwned = st.allAlbums.filter((a) => a.ownerId === active.id)
  const heading = isEdit ? 'Sửa album' : isAppend ? 'Thêm ảnh' : 'Đăng kỷ niệm'

  const formBody = isAppend
    ? myOwned.length
      ? `<form class="studio-form" data-append-form>
          <label class="studio-field">
            <span>Chọn album của ${escapeHtml(active.name)} muốn thêm ảnh</span>
            <select name="targetAlbumId">
              ${myOwned
                .map(
                  (p) => `<option value="${escapeHtml(p.id)}" ${p.id === studioState.targetAlbumId ? 'selected' : ''}>${escapeHtml(p.title)} (${p.date ? MemoryStore.formatVietnameseDate(p.date) : p.year})</option>`,
                )
                .join('')}
            </select>
          </label>
          <label class="dropzone" data-dropzone>
            <div class="dropzone-idle">
              <strong>Chọn ảnh hoặc video ngắn từ máy</strong>
              <small>Hỗ trợ JPG, PNG, WebP, MP4, WebM, MOV (video tối đa 25 MB, khuyến nghị ≤ 15 MB).</small>
            </div>
            <div class="dropzone-loader" data-dropzone-loader aria-live="polite" hidden>
              <span class="dropzone-spinner" aria-hidden="true"></span>
              <span data-dropzone-loader-text>Đang xử lý &amp; tải tệp…</span>
            </div>
            <input type="file" accept="image/*,video/mp4,video/webm,video/quicktime" multiple data-studio-files hidden />
          </label>
          <div class="studio-video-url-bar">
            <input type="url" data-video-url-input placeholder="Hoặc dán link YouTube / .mp4 (https://…)" aria-label="Liên kết video YouTube hoặc MP4" autocomplete="off" />
            <button type="button" class="action-outline" data-add-video-url>+ Thêm video</button>
          </div>
          <div>
            <button type="button" class="action-outline" data-toggle-shared-picker>+ Dùng lại ảnh từ kỷ niệm được chia sẻ</button>
          </div>
          <div data-shared-picker-box>${renderSharedPicker()}</div>
          <div data-upload-list>${renderUploadPhotosGrid()}</div>
          <div class="studio-submit-bar">
            <button type="submit" class="studio-submit">Thêm vào album đã chọn</button>
            <span class="studio-status" role="status" data-studio-status>${escapeHtml(studioState.status)}</span>
          </div>
        </form>`
      : `<p class="copy">${escapeHtml(active.name)} chưa sở hữu album nào. Hãy chuyển sang mục "Tạo album mới" nhé.</p>`
    : `<form class="studio-form" data-studio-form>
        <div class="studio-owner-note">
          ${
            st.isLoggedIn
              ? `Chủ sở hữu album: <strong>${escapeHtml(active.name)}</strong> · <a href="#circle">Đổi người đăng</a>`
              : `Chế độ dùng thử: đăng <strong>Thư tay chỉ chữ</strong>, tải ảnh/video hoặc chọn màu &amp; nhạc nền. <strong>Đăng ký khi bấm xuất bản</strong> để lưu Cloud &amp; lấy mã QR.`
          }
        </div>

        <label class="dropzone" data-dropzone>
          <div class="dropzone-idle">
            <strong>Chọn ảnh / video từ máy (không bắt buộc nếu viết Thư tay)</strong>
            <small>Ảnh tự động nén WebP. Video MP4/WebM/MOV tối đa 25 MB (khuyến nghị ≤ 15 MB để tiết kiệm dung lượng).</small>
          </div>
          <div class="dropzone-loader" data-dropzone-loader aria-live="polite" hidden>
            <span class="dropzone-spinner" aria-hidden="true"></span>
            <span data-dropzone-loader-text>Đang xử lý &amp; tải tệp…</span>
          </div>
          <input type="file" accept="image/*,video/mp4,video/webm,video/quicktime" multiple data-studio-files hidden />
        </label>
        <div class="studio-media-actions">
          <div class="studio-video-url-bar">
            <input type="url" data-video-url-input placeholder="Dán link YouTube hoặc MP4 trực tiếp (https://…)" aria-label="Liên kết video YouTube hoặc MP4" autocomplete="off" />
            <button type="button" class="action-outline" data-add-video-url>+ Thêm video</button>
          </div>
          <button type="button" class="action-outline" data-toggle-shared-picker>+ Dùng ảnh được chia sẻ</button>
        </div>
        <div data-shared-picker-box>${renderSharedPicker()}</div>
        <div data-upload-list>${renderUploadPhotosGrid()}</div>

        <div class="field-row">
          <label class="studio-field">
            <span>Tiêu đề album</span>
            <input name="title" maxlength="60" value="${escapeHtml(studioState.title)}" placeholder="Ví dụ: Phú Quốc 2026" />
          </label>
          <label class="studio-field">
            <span>Ngày kỷ niệm</span>
            <input name="date" type="date" value="${escapeHtml(studioState.date)}" />
          </label>
        </div>

        <div class="studio-field">
          <span>Chọn ngăn kỷ niệm</span>
          <div class="cat-picker" role="group" aria-label="Chủ đề kỷ niệm">
            ${['solo', 'couple', 'family', 'friends', 'pets']
              .map(
                (key) => `<button type="button" data-studio-cat="${key}" aria-pressed="${studioState.category === key}">${CATEGORY_MAP[key]}</button>`,
              )
              .join('')}
          </div>
        </div>

        <div class="studio-field">
          <span>Ai được xem album này?</span>
          ${
            isSolo
              ? `<p class="solo-lock-note">Ngăn <strong>Bản thân</strong> luôn giữ kín — chỉ một mình ${escapeHtml(active.name)} xem được.</p>`
              : `<div class="cat-picker" role="group" aria-label="Chọn quyền xem album">
                  <button type="button" data-studio-share="private" aria-pressed="${studioState.shareMode === 'private'}">Chỉ mình tôi</button>
                  <button type="button" data-studio-share="linked" aria-pressed="${studioState.shareMode === 'linked'}">Nhóm ${escapeHtml(catLabel)}</button>
                  <button type="button" data-studio-share="selected" aria-pressed="${studioState.shareMode === 'selected'}">Chọn vài người</button>
                </div>
                ${
                  studioState.shareMode === 'selected'
                    ? scopedLinkedMembers.length
                      ? `<div class="perm-people">
                          <span>Chọn ai trong ngăn ${escapeHtml(catLabel)} được xem:</span>
                          ${scopedLinkedMembers
                            .map(
                              (o) => `<label class="person-check">
                                <input type="checkbox" data-studio-allow="${escapeHtml(o.id)}" ${studioState.allowedMembers.includes(o.id) ? 'checked' : ''} />
                                <span>${escapeHtml(o.name)} (${escapeHtml(o.code)})</span>
                              </label>`,
                            )
                            .join('')}
                        </div>`
                      : `<p class="solo-lock-note">Chưa có ai kết nối với ${escapeHtml(active.name)} trong ngăn ${escapeHtml(catLabel)}. <a href="#circle">Mở trang Liên kết</a> để mời trước.</p>`
                    : `<p class="circle-sub">Hiện có <strong>${scopedLinkedMembers.length} người</strong> đã kết nối trong ngăn ${escapeHtml(catLabel)}. Các ngăn khác luôn tách biệt.</p>`
                }`
          }
        </div>

        <label class="studio-field">
          <span>Câu chuyện / Nhật ký / Thư tay</span>
          <textarea name="story" rows="5" maxlength="3800" placeholder="Kể lại câu chuyện, viết một bức thư tay hoặc nhật ký ngày hôm ấy (có thể đăng bài chỉ có chữ mà không cần ảnh)…">${escapeHtml(studioState.story)}</textarea>
        </label>

        ${(() => {
          const themesMod = get('themes')
          const particleTypes = Array.isArray(themesMod.PARTICLE_TYPES) ? themesMod.PARTICLE_TYPES : []
          const presetTracks = Array.isArray(themesMod.PRESET_TRACKS) ? themesMod.PRESET_TRACKS : []
          const moodPresets = Array.isArray(themesMod.MOOD_PRESETS) ? themesMod.MOOD_PRESETS : []
          const textSizes = Array.isArray(themesMod.ALBUM_TEXT_SIZES) ? themesMod.ALBUM_TEXT_SIZES : []
          const fontStyles = Array.isArray(themesMod.ALBUM_FONT_STYLES) ? themesMod.ALBUM_FONT_STYLES : []
          const prefs = typeof st.getActivePrefs === 'function' ? st.getActivePrefs() : {}
          const activeParticle = studioState.particleType
            ? studioState.particleType
            : prefs?.particlesEnabled
              ? String(prefs.particleType || 'petals')
              : 'off'
          const activeAudioUrl = String(studioState.audioUrl || '').trim()
          const palettesList = Array.isArray(get('projects').PALETTES) ? get('projects').PALETTES : []
          const activeTab = ['mood', 'style', 'media', 'capsule'].includes(studioState.customizeTab)
            ? studioState.customizeTab
            : 'mood'
          const safeTextSize = ['sm', 'md', 'lg'].includes(studioState.textSize) ? studioState.textSize : 'md'
          const safeFontStyle = ['editorial', 'modern', 'hand'].includes(studioState.fontStyle) ? studioState.fontStyle : 'editorial'
          const safeOverlay = Number.isFinite(Number(studioState.bgOverlay))
            ? Math.max(0, Math.min(85, Math.round(Number(studioState.bgOverlay))))
            : 48
          const safeBlur = Number.isFinite(Number(studioState.bgBlur))
            ? Math.max(0, Math.min(16, Math.round(Number(studioState.bgBlur))))
            : 0
          const tabDefs = [
            ['mood', 'Mẫu nhanh'],
            ['style', 'Màu & Chữ'],
            ['media', 'Nhạc & Hiệu ứng'],
            ['capsule', 'Hẹn giờ'],
          ]
          return `<fieldset class="studio-customize-box">
            <legend>Cài đặt giao diện &amp; Cảm xúc</legend>

            <div class="studio-customize-tabs" role="tablist" aria-label="Nhóm tùy chỉnh album">
              ${tabDefs
                .map(
                  ([key, label]) => `<button type="button" role="tab" class="studio-customize-tab" data-studio-customize-tab="${key}" aria-selected="${activeTab === key}" aria-controls="studio-tab-${key}">${label}</button>`,
                )
                .join('')}
            </div>

            <div id="studio-tab-mood" class="studio-tab-panel" role="tabpanel" data-studio-tab-panel="mood" ${activeTab !== 'mood' ? 'hidden' : ''}>
              <p class="circle-sub">Chạm 1 lần để tự phối màu bìa, kiểu chữ, nhạc nền, hạt bay và độ mờ nền theo tâm trạng album.</p>
              <div class="mood-preset-grid" role="group" aria-label="Chọn mẫu cảm xúc nhanh">
                ${moodPresets
                  .map((mp) => {
                    const pl = palettesList.find((p) => p.id === mp.paletteId) || palettesList[0] || { surface: '#141210', color: '#fffdf4' }
                    const isPicked = studioState.mood === mp.id
                    return `<button type="button" class="mood-preset-btn" data-studio-mood="${escapeHtml(mp.id)}" aria-pressed="${isPicked}">
                      <span class="mood-preset-swatch" style="background:${escapeHtml(pl.surface)};border-color:${escapeHtml(pl.color)}" aria-hidden="true"></span>
                      <span class="mood-preset-meta">
                        <strong>${escapeHtml(mp.name)}</strong>
                        <small>${escapeHtml(mp.desc)}</small>
                      </span>
                    </button>`
                  })
                  .join('')}
              </div>
            </div>

            <div id="studio-tab-style" class="studio-tab-panel" role="tabpanel" data-studio-tab-panel="style" ${activeTab !== 'style' ? 'hidden' : ''}>
              <div class="studio-field">
                <span>Bảng màu bìa album</span>
                <div class="palette-picker" role="group" aria-label="Chọn bảng màu bìa album">
                  ${palettesList
                    .map(
                      (pl, idx) => `<button type="button" class="palette-swatch" data-studio-palette="${idx}" aria-pressed="${studioState.paletteIndex === idx}" title="${escapeHtml(pl.name)}" aria-label="Chọn bảng màu ${escapeHtml(pl.name)}">
                        <span class="palette-swatch-dot" style="background: ${escapeHtml(pl.surface)}; border-color: ${escapeHtml(pl.color)}" aria-hidden="true"></span>
                        <span class="palette-swatch-name">${escapeHtml(pl.name)}</span>
                      </button>`,
                    )
                    .join('')}
                </div>
              </div>

              <div class="field-row">
                ${
                  textSizes.length
                    ? `<div class="studio-field">
                        <span>Cỡ chữ nội dung album</span>
                        <div class="cat-picker" role="group" aria-label="Chọn cỡ chữ">
                          ${textSizes
                            .map(
                              (sz) => `<button type="button" data-studio-text-size="${escapeHtml(sz.id)}" aria-pressed="${safeTextSize === sz.id}">${escapeHtml(sz.name)}</button>`,
                            )
                            .join('')}
                        </div>
                      </div>`
                    : ''
                }
                ${
                  fontStyles.length
                    ? `<div class="studio-field">
                        <span>Kiểu chữ tiêu đề</span>
                        <div class="cat-picker" role="group" aria-label="Chọn kiểu chữ">
                          ${fontStyles
                            .map(
                              (ft) => `<button type="button" data-studio-font-style="${escapeHtml(ft.id)}" aria-pressed="${safeFontStyle === ft.id}" title="${escapeHtml(ft.desc)}">${escapeHtml(ft.name)}</button>`,
                            )
                            .join('')}
                        </div>
                      </div>`
                    : ''
                }
              </div>

              <div class="field-row">
                <label class="studio-field studio-range-row">
                  <span class="studio-range-head">
                    <span>Độ phủ tối ảnh nền</span>
                    <output data-studio-range-val="bgOverlay">${safeOverlay}%</output>
                  </span>
                  <input type="range" name="bgOverlay" min="0" max="85" step="1" value="${safeOverlay}" aria-label="Độ phủ tối ảnh nền" />
                </label>
                <label class="studio-field studio-range-row">
                  <span class="studio-range-head">
                    <span>Độ mờ ảnh nền (blur)</span>
                    <output data-studio-range-val="bgBlur">${safeBlur}px</output>
                  </span>
                  <input type="range" name="bgBlur" min="0" max="16" step="1" value="${safeBlur}" aria-label="Độ mờ ảnh nền" />
                </label>
              </div>
            </div>

            <div id="studio-tab-media" class="studio-tab-panel" role="tabpanel" data-studio-tab-panel="media" ${activeTab !== 'media' ? 'hidden' : ''}>
              <div class="studio-field">
                <span>Nhạc nền tuyển chọn sẵn</span>
                ${
                  presetTracks.length
                    ? `<div class="preset-track-picker" role="group" aria-label="Chọn nhạc nền không lời có sẵn">
                        <button type="button" class="preset-track-btn" data-studio-preset-track="off" aria-pressed="${!activeAudioUrl}">Không nhạc</button>
                        ${presetTracks
                          .map(
                            (tr) => `<button type="button" class="preset-track-btn" data-studio-preset-track="${escapeHtml(tr.id)}" aria-pressed="${activeAudioUrl === tr.url}" title="${escapeHtml(tr.desc)}">♪ ${escapeHtml(tr.name)}</button>`,
                          )
                          .join('')}
                      </div>`
                    : ''
                }
                <div class="field-row" style="margin-top:0.45em">
                  <label class="studio-field">
                    <span>Hoặc link nhạc riêng (https://…mp3/m4a)</span>
                    <input name="audioUrl" type="text" inputmode="url" maxlength="512" value="${escapeHtml(studioState.audioUrl)}" placeholder="https://media.luukyniem.com/nhac-nen.mp3" />
                  </label>
                  <label class="studio-field">
                    <span>Tên bản nhạc hiển thị</span>
                    <input name="audioName" maxlength="120" value="${escapeHtml(studioState.audioName)}" placeholder="Ví dụ: Piano buổi sáng" />
                  </label>
                </div>
                <div class="studio-audio-preview-row">
                  <button type="button" class="action-outline studio-audio-preview-btn" data-studio-audio-preview>Nghe thử nhạc</button>
                  <small class="circle-sub">Người nhận chạm nút “Mở kỷ niệm” để phát nhạc mượt mà trên cả iOS/Safari.</small>
                </div>
              </div>

              ${
                particleTypes.length
                  ? `<div class="studio-field">
                      <span>Hiệu ứng hạt bay (đồng bộ sang link ?id=…)</span>
                      <div class="cat-picker" role="group" aria-label="Chọn hiệu ứng hạt bay">
                        <button type="button" data-studio-particle="off" aria-pressed="${activeParticle === 'off'}">Tắt</button>
                        ${particleTypes
                          .map(
                            (pt) => `<button type="button" data-studio-particle="${escapeHtml(pt.id)}" aria-pressed="${activeParticle === pt.id}">${escapeHtml(pt.name)}</button>`,
                          )
                          .join('')}
                      </div>
                    </div>`
                  : ''
              }

              <div class="studio-timer-shortcut">
                <small class="circle-sub">Đồng hồ đếm ngày cá nhân hiển thị trên thanh đầu trang.</small>
                <button type="button" class="action-outline studio-audio-preview-btn" data-open-timers>Chỉnh đồng hồ đếm ngày</button>
              </div>
            </div>

            <div id="studio-tab-capsule" class="studio-tab-panel" role="tabpanel" data-studio-tab-panel="capsule" ${activeTab !== 'capsule' ? 'hidden' : ''}>
              <div class="studio-field studio-capsule-box">
                <span>Hẹn giờ mở niêm phong (tùy chọn · Time-Capsule)</span>
                <div class="field-row">
                  <label class="studio-field">
                    <span>Ngày &amp; giờ mở khóa</span>
                    <input name="unlockAt" type="datetime-local" value="${escapeHtml(studioState.unlockAt || '')}" />
                  </label>
                  <label class="studio-field">
                    <span>Lời gợi ý bí mật (≤ 140 ký tự)</span>
                    <input name="unlockHint" type="text" maxlength="140" value="${escapeHtml(studioState.unlockHint || '')}" placeholder="Ví dụ: Quà kỷ niệm 1 năm của hai đứa…" />
                  </label>
                </div>
                <div class="studio-capsule-foot">
                  <small class="circle-sub">Để trống nếu muốn mở ngay. Trước giờ hẹn, người nhận sẽ thấy đồng hồ đếm ngược; chủ album vẫn xem và sửa bình thường.</small>
                  ${
                    studioState.unlockAt
                      ? `<button type="button" class="action-outline studio-capsule-clear" data-studio-clear-unlock>Gỡ hẹn giờ</button>`
                      : ''
                  }
                </div>
              </div>
            </div>
          </fieldset>`
        })()}

        <details class="studio-advanced" data-studio-advanced ${studioState.advancedOpen ? 'open' : ''}>
          <summary>Tùy chọn nâng cao (mã hóa riêng tư, địa điểm, trích dẫn…)</summary>
          <div class="studio-advanced-body">
            <div class="studio-field">
              <span>Chế độ bảo vệ tệp ảnh</span>
              <div class="cat-picker" role="group" aria-label="Chọn chế độ bảo vệ ảnh">
                <button type="button" data-studio-visibility="public" aria-pressed="${studioState.mediaVisibility !== 'encrypted'}">Bình thường (dùng được QR)</button>
                <button type="button" data-studio-visibility="encrypted" aria-pressed="${studioState.mediaVisibility === 'encrypted'}">Mã hóa riêng tư</button>
              </div>
              <small class="circle-sub">Bật bảo vệ nâng cao nếu muốn khóa ảnh riêng tư tuyệt đối; lưu ý khách chưa đăng nhập sẽ không xem được ảnh đã mã hóa.</small>
            </div>

            ${
              !isSolo
                ? `<label class="reuse-check studio-reuse">
                    <input type="checkbox" data-studio-reuse ${studioState.allowPhotoReuse ? 'checked' : ''} />
                    <span>Cho phép người được chia sẻ trong ngăn ${escapeHtml(catLabel)} dùng lại ảnh này</span>
                  </label>`
                : ''
            }

            <div class="field-row">
              <label class="studio-field">
                <span>Địa điểm</span>
                <input name="location" maxlength="80" value="${escapeHtml(studioState.location)}" placeholder="Ví dụ: Bãi Sao, Phú Quốc" />
              </label>
              <label class="studio-field">
                <span>Những người trong ảnh</span>
                <input name="people" maxlength="80" value="${escapeHtml(studioState.people)}" placeholder="Ví dụ: An (A) &amp; Bình (B)" />
              </label>
            </div>

            <label class="studio-field">
              <span>Câu dẫn ngắn</span>
              <input name="lead" maxlength="160" value="${escapeHtml(studioState.lead)}" placeholder="Ví dụ: Ba ngày nắng vàng và những buổi chiều lặng gió bên nhau." />
            </label>

            <label class="studio-field">
              <span>Một câu trích dẫn ngắn (không bắt buộc)</span>
              <input name="quote" maxlength="200" value="${escapeHtml(studioState.quote)}" placeholder="Ví dụ: Đi đâu cũng được, miễn là đi cùng nhau." />
            </label>
          </div>
        </details>

        <div class="studio-submit-bar">
          <button type="submit" class="studio-submit">${isEdit ? 'Lưu thay đổi album' : st.isLoggedIn ? 'Đăng album kỷ niệm' : 'Xem trang của bạn'}</button>
          ${isEdit ? `<a href="#case/${escapeHtml(studioState.editingId)}" class="action">Hủy chỉnh sửa</a>` : ''}
          <span class="studio-status" role="status" data-studio-status>${escapeHtml(studioState.status)}</span>
        </div>
      </form>`

  const mobileView = studioState.mobileView === 'preview' ? 'preview' : 'edit'
  return `<section class="studio">
    <div class="studio-head">
      <h1>${lettering(heading)}</h1>
      <button type="button" class="studio-tour-btn" data-start-tour="post" aria-label="Xem hướng dẫn tạo trang kỷ niệm" title="Hướng dẫn tạo album">?</button>
    </div>
    <div class="studio-mode-bar">
      <div class="studio-tabs" role="group" aria-label="Chế độ đăng ảnh">
        <button type="button" data-studio-mode="create" aria-pressed="${studioState.mode === 'create'}">Tạo album mới</button>
        <button type="button" data-studio-mode="append" aria-pressed="${studioState.mode === 'append'}">Thêm ảnh vào album có sẵn</button>
      </div>
      <a href="#work" class="action">Xem trang chủ ${jump}</a>
    </div>
    <div class="studio-mobile-view-bar" role="tablist" aria-label="Chuyển đổi chỉnh sửa và xem trước">
      <button type="button" role="tab" data-studio-view="edit" aria-selected="${mobileView === 'edit'}" aria-pressed="${mobileView === 'edit'}">Chỉnh sửa</button>
      <button type="button" role="tab" data-studio-view="preview" aria-selected="${mobileView === 'preview'}" aria-pressed="${mobileView === 'preview'}">Xem trước</button>
    </div>
    <div class="studio-grid" data-mobile-view="${mobileView}">
      <div class="studio-editor-col">${formBody}</div>
      <aside class="preview-sticky studio-preview-col" data-studio-preview>${studioPreviewHtml()}</aside>
    </div>
    <div class="studio-toast" data-studio-toast role="status" aria-live="polite" hidden></div>
    <button type="button" class="studio-floating-submit" data-studio-floating-submit aria-hidden="true" tabindex="-1">${isEdit ? 'Lưu thay đổi album' : isAppend ? 'Thêm vào album đã chọn' : st.isLoggedIn ? 'Đăng album kỷ niệm' : 'Xem trang của bạn'}</button>
  </section><footer><a href="#work">${grid} Về trang chủ ${jump}</a></footer>`
}

let floatingObserver = null
let floatingInlineVisible = false

function attachPreviewFallback() {
  const img = st.main?.querySelector('[data-preview-cover-img]')
  if (!img || img.dataset.fallbackBound === '1') return
  img.dataset.fallbackBound = '1'
  img.addEventListener('error', () => {
    if (img.dataset.fallbackApplied === '1') return
    img.dataset.fallbackApplied = '1'
    img.src = './pic/anh2.jpg'
  })
}

function hasStudioDraftContent() {
  return Boolean(
    studioState.photos.length > 0 ||
      String(studioState.story || '').trim().length > 0 ||
      String(studioState.title || '').trim().length > 0,
  )
}

function syncFloatingSubmit() {
  const btn = st.main?.querySelector('[data-studio-floating-submit]')
  const inlineBar = st.main?.querySelector('.studio-submit-bar')
  if (!btn || !inlineBar) return
  const shouldFloat = hasStudioDraftContent() && !floatingInlineVisible
  btn.classList.toggle('is-visible', shouldFloat)
  btn.setAttribute('aria-hidden', shouldFloat ? 'false' : 'true')
  btn.tabIndex = shouldFloat ? 0 : -1
  inlineBar.classList.toggle('is-docked-target', hasStudioDraftContent() && floatingInlineVisible)
}

function teardownFloatingSubmit() {
  if (floatingObserver) {
    floatingObserver.disconnect()
    floatingObserver = null
  }
  floatingInlineVisible = false
}

function bindFloatingSubmit() {
  teardownFloatingSubmit()
  attachPreviewFallback()
  const advDetails = st.main?.querySelector('[data-studio-advanced]')
  if (advDetails) {
    advDetails.addEventListener('toggle', () => {
      if (!advDetails.isConnected) return
      studioState.advancedOpen = advDetails.open
    })
  }
  const btn = st.main?.querySelector('[data-studio-floating-submit]')
  const inlineBar = st.main?.querySelector('.studio-submit-bar')
  if (!btn || !inlineBar) return

  btn.addEventListener('click', () => {
    const form = st.main?.querySelector('[data-studio-form], [data-append-form]')
    if (!form) return
    if (typeof form.requestSubmit === 'function') {
      form.requestSubmit()
    } else {
      form.querySelector('button[type="submit"]')?.click()
    }
  })

  if (typeof IntersectionObserver === 'function') {
    floatingObserver = new IntersectionObserver(
      (entries) => {
        floatingInlineVisible = entries.some((entry) => entry.isIntersecting)
        syncFloatingSubmit()
      },
      { threshold: 0.15 },
    )
    floatingObserver.observe(inlineBar)
  } else {
    floatingInlineVisible = false
  }
  syncFloatingSubmit()
}

function syncStudioPreview() {
  const box = st.main.querySelector('[data-studio-preview]')
  if (box) box.innerHTML = studioPreviewHtml()
  attachPreviewFallback()
  syncFloatingSubmit()
}

function syncStudioUploadList() {
  const list = st.main.querySelector('[data-upload-list]')
  if (list) list.innerHTML = renderUploadPhotosGrid()
  syncStudioPreview()
  syncFloatingSubmit()
}

function syncSharedPicker() {
  const box = st.main.querySelector('[data-shared-picker-box]')
  if (box) box.innerHTML = renderSharedPicker()
}

let studioToastTimer = null

function showStudioToast(message, kind = 'info', durationMs = 3400) {
  const el = st.main?.querySelector('[data-studio-toast]')
  if (!el || !message) return
  el.textContent = String(message)
  el.dataset.kind = kind
  el.hidden = false
  el.classList.add('is-visible')
  if (studioToastTimer) {
    clearTimeout(studioToastTimer)
    studioToastTimer = null
  }
  studioToastTimer = setTimeout(() => {
    studioToastTimer = null
    el.classList.remove('is-visible')
    setTimeout(() => {
      if (!el.classList.contains('is-visible')) el.hidden = true
    }, 240)
  }, Math.max(1200, durationMs))
}

function addExternalVideoUrl(rawUrl) {
  const statusEl = st.main?.querySelector('[data-studio-status]')
  const parsed = parseExternalVideoUrl(rawUrl)
  if (!parsed.ok) {
    studioState.status = parsed.error
    if (statusEl) statusEl.textContent = parsed.error
    showStudioToast(parsed.error, 'error', 4200)
    return false
  }
  studioState.photos.push({
    type: parsed.type,
    src: parsed.src,
    remoteSrc: parsed.src,
    previewSrc: parsed.src,
    poster: parsed.poster || '',
    posterRemote: parsed.poster || '',
    posterPreview: parsed.poster || '',
    caption: parsed.label,
    alt: parsed.label,
    credit: '',
    media: null,
  })
  studioState.status =
    parsed.type === 'embed'
      ? 'Đã thêm video YouTube vào album.'
      : 'Đã thêm liên kết video vào album.'
  if (statusEl) statusEl.textContent = studioState.status
  showStudioToast(studioState.status, 'success')
  syncStudioUploadList()
  return true
}

async function handleStudioFiles(fileList) {
  const candidates = [...(fileList || [])]
    .map((file) => {
      const info = resolveStudioFileKind(file)
      return info ? { file, ...info } : null
    })
    .filter(Boolean)
  if (!candidates.length) return
  const statusEl = st.main.querySelector('[data-studio-status]')
  const isGuestDraft = !st.isLoggedIn
  if (!isGuestDraft) {
    const actorKey = typeof MemoryStore.getActiveMemberId === 'function' ? await MemoryStore.getActiveMemberId() : 'anon'
    const guard = await enforceActionGuard('upload', { actorKey })
    if (!guard.allowed) {
      if (statusEl) statusEl.textContent = guard.message
      showStudioToast(guard.message, 'error')
      return
    }
  }

  const dropzone = st.main.querySelector('[data-dropzone]')
  const loaderEl = dropzone?.querySelector('[data-dropzone-loader]')
  const loaderTextEl = dropzone?.querySelector('[data-dropzone-loader-text]')
  const fileInput = dropzone?.querySelector('[data-studio-files]')
  const setUploadingUi = (active, text = '') => {
    if (dropzone) {
      dropzone.classList.toggle('is-uploading', active)
      dropzone.setAttribute('aria-busy', active ? 'true' : 'false')
    }
    if (loaderEl) loaderEl.hidden = !active
    if (loaderTextEl && text) loaderTextEl.textContent = text
    if (fileInput) fileInput.disabled = active
    if (statusEl && text) statusEl.textContent = text
  }

  setUploadingUi(true, `Đang xử lý & tải tệp 1/${candidates.length}…`)

  const isEncrypted = studioState.mediaVisibility === 'encrypted' || studioState.category === 'solo'
  let added = 0
  const failedFiles = []
  try {
    for (let i = 0; i < candidates.length; i++) {
      const { file, kind, mime } = candidates[i]
      const label = kind === 'video' ? 'video' : 'ảnh'
      setUploadingUi(true, `Đang xử lý & tải ${label} ${i + 1}/${candidates.length}…`)
      try {
        const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()
        if (kind === 'video') {
          if (file.size > MAX_STUDIO_VIDEO_BYTES) {
            throw new Error('Video vượt quá 25 MB. Hãy nén ngắn hơn hoặc dán link YouTube.')
          }
          const posterFile = await captureVideoPoster(file).catch(() => null)
          if (isGuestDraft) {
            const previewSrc = URL.createObjectURL(file)
            const posterPreview = posterFile ? URL.createObjectURL(posterFile) : ''
            studioState.photos.push({
              type: 'video',
              src: '',
              remoteSrc: '',
              previewSrc,
              poster: '',
              posterRemote: '',
              posterPreview,
              caption: baseName || `Video ${studioState.photos.length + 1}`,
              alt: baseName || 'Video kỷ niệm',
              credit: '',
              media: null,
              file,
              posterFile: posterFile || null,
              isLocalDraft: true,
            })
            added++
          } else {
            const mediaRecord = await MemoryStore.uploadMedia(file, {
              visibility: isEncrypted ? 'encrypted' : 'public',
              mimeType: mime,
              skipSanitize: true,
            })
            const permanentUrl =
              mediaRecord.url && !String(mediaRecord.url).startsWith('blob:')
                ? String(mediaRecord.url)
                : ''
            const previewSrc =
              isEncrypted || !permanentUrl
                ? await MemoryStore.getMediaUrl(mediaRecord)
                : permanentUrl
            let posterRemote = ''
            let posterPreview = ''
            if (posterFile) {
              try {
                const posterRec = await MemoryStore.uploadMedia(posterFile, {
                  visibility: isEncrypted ? 'encrypted' : 'public',
                  mimeType: posterFile.type || 'image/webp',
                  skipSanitize: true,
                })
                posterRemote =
                  posterRec.url && !String(posterRec.url).startsWith('blob:')
                    ? String(posterRec.url)
                    : ''
                posterPreview =
                  isEncrypted || !posterRemote
                    ? await MemoryStore.getMediaUrl(posterRec)
                    : posterRemote
              } catch {
                // Giữ video ngay cả khi ảnh bìa tự chụp không tải lên được
              }
            }
            studioState.photos.push({
              type: 'video',
              src: permanentUrl,
              remoteSrc: permanentUrl,
              previewSrc,
              poster: posterRemote,
              posterRemote,
              posterPreview,
              caption: baseName || `Video ${studioState.photos.length + 1}`,
              alt: baseName || 'Video kỷ niệm',
              credit: '',
              media: mediaRecord,
            })
            added++
          }
          continue
        }

        // Khử sạch 100% tọa độ GPS & EXIF qua <canvas> -> .webp trước khi dùng hoặc gửi lên Cloudflare R2
        let cleanFile = file
        try {
          const sanitized = await sanitizeImage(file, { maxDim: 1440, quality: 0.84 })
          cleanFile = sanitized.file || file
        } catch {
          cleanFile = file
        }
        if (isGuestDraft) {
          const previewSrc = URL.createObjectURL(cleanFile)
          studioState.photos.push({
            type: 'image',
            src: '',
            remoteSrc: '',
            previewSrc,
            poster: '',
            posterRemote: '',
            posterPreview: '',
            caption: baseName || `Ảnh ${studioState.photos.length + 1}`,
            alt: baseName || 'Ảnh kỷ niệm',
            credit: '',
            media: null,
            file: cleanFile,
            isLocalDraft: true,
          })
          added++
        } else {
          const mediaRecord = await MemoryStore.uploadMedia(cleanFile, {
            visibility: isEncrypted ? 'encrypted' : 'public',
            mimeType: cleanFile.type || 'image/webp',
            skipSanitize: true,
          })
          const permanentUrl =
            mediaRecord.url && !String(mediaRecord.url).startsWith('blob:')
              ? String(mediaRecord.url)
              : ''
          const previewSrc =
            isEncrypted || !permanentUrl
              ? await MemoryStore.getMediaUrl(mediaRecord)
              : permanentUrl
          studioState.photos.push({
            type: 'image',
            src: permanentUrl,
            remoteSrc: permanentUrl,
            previewSrc,
            poster: '',
            posterRemote: '',
            posterPreview: '',
            caption: baseName || `Ảnh ${studioState.photos.length + 1}`,
            alt: baseName || 'Ảnh kỷ niệm',
            credit: '',
            media: mediaRecord,
          })
          added++
        }
      } catch (err) {
        const reason = err?.message || `lỗi tải ${label}`
        failedFiles.push(`${file.name} (${reason})`)
      }
    }
  } finally {
    setUploadingUi(false)
  }

  if (failedFiles.length) {
    const failedSummary = failedFiles.slice(0, 3).join(', ')
    const extraCount = failedFiles.length > 3 ? ` và ${failedFiles.length - 3} tệp khác` : ''
    studioState.status = added
      ? `Đã tải ${added}/${candidates.length} tệp. Lỗi: ${failedSummary}${extraCount}.`
      : `Không tải được tệp nào. Lỗi: ${failedSummary}${extraCount}.`
    showStudioToast(studioState.status, 'error', 4800)
  } else if (added) {
    studioState.status = isGuestDraft
      ? `Đã thêm ${added}/${candidates.length} tệp xem thử trên máy. Đăng ký khi xuất bản để lưu lên Cloud.`
      : `Đã tải xong ${added}/${candidates.length} tệp, sẵn sàng lưu album.`
    showStudioToast(studioState.status, 'success')
  } else {
    studioState.status = 'Không tải lên được tệp nào.'
    showStudioToast(studioState.status, 'error')
  }
  syncStudioUploadList()
  if (statusEl) statusEl.textContent = studioState.status
}


  return {
    getState: () => studioState,
    setState: (patch) => Object.assign(studioState, patch),
    resetStudioCreate,
    loadAlbumIntoStudio,
    getReusableSharedPhotos,
    renderSharedPicker,
    studioPreviewHtml,
    renderUploadPhotosGrid,
    renderStudioPage,
    syncStudioPreview,
    syncStudioUploadList,
    syncSharedPicker,
    handleStudioFiles,
    addExternalVideoUrl,
    showStudioToast,
    bindFloatingSubmit,
    syncFloatingSubmit,
    teardownFloatingSubmit,
  }
}
