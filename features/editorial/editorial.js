// Shared editorial sections for album detail pages and the about/story page.
import { escapeHtml, sanitizeUrl } from '../../core/dom.js'
import {
  formatAlbumMediaBadge,
  getAlbumMediaCounts,
  getMediaPosterSrc,
  inferMediaType,
  isVideoLikeType,
} from '../../core/media.js'

export function init(context) {
  function fmtDate(val) {
    return context?.storage?.formatVietnameseDate?.(val) || String(val || '')
  }

  function albumLegend(p, { getMemberDisplay, shareModes, categoryMap }) {
    const dateText = fmtDate(p.date || `${p.year}-01-01`)
    const isGuestView = Boolean(context.getService?.('appState')?.guestView)
    const ownerText =
      String(p.ownerDisplay || '').trim() ||
      (isGuestView ? 'Người gửi kỷ niệm' : getMemberDisplay(p.ownerId))
    const metadata = `<dl class="legend folio">
      <div><dt>Ngày chụp</dt><dd>${escapeHtml(dateText)}</dd></div>
      <div><dt>${isGuestView ? 'Người gửi' : 'Chủ sở hữu'}</dt><dd>${escapeHtml(ownerText)}</dd></div>
      ${isGuestView ? '' : `<div><dt>Quyền chia sẻ</dt><dd>${escapeHtml(shareModes[p.shareMode] || 'Người liên kết')}</dd></div>`}
      <div><dt>Chủ đề</dt><dd>${escapeHtml(p.categoryLabel || categoryMap[p.category] || 'Kỷ niệm')}</dd></div>
    </dl>`
    return context.callFeature(
      'grids',
      'memoryNotes',
      () => `<section class="notebook rail" aria-label="Thông tin kỷ niệm">${metadata}</section>`,
      p,
      metadata,
    )
  }

  function formatStoryParagraphs(rawText) {
    const clean = String(rawText || '').trim()
    if (!clean) return ''
    return clean
      .split(/\n{2,}/)
      .map((para) => `<p>${escapeHtml(para).replace(/\n/g, '<br>')}</p>`)
      .join('')
  }

  function albumStoryBody(p, isOwner = true, helpers = {}) {
    const rawGallery = Array.isArray(p.gallery) ? p.gallery : []
    const gallery = rawGallery.length
      ? rawGallery.filter((item) => item && (item.src || getMediaPosterSrc(item)))
      : p.cover
        ? [{ type: 'image', src: p.cover, caption: p.title, alt: p.alt || p.title }]
        : []
    const isTextOnly = gallery.length === 0
    const counts = getAlbumMediaCounts({ ...p, gallery })
    const sectionLabel = formatAlbumMediaBadge(counts)

    const isGuestView = Boolean(context.getService?.('appState')?.guestView)
    const frameLabHtml = isGuestView || isTextOnly ? '' : context.callFeature('proofs', 'frameLabSection', '', p)

    const gallerySectionHtml = isTextOnly && !isOwner
      ? ''
      : isTextOnly && isOwner
        ? `<section class="memory-gallery-section is-empty-letter chapter" id="album-photos">
            <div class="memory-gallery-head">
              <div>
                <span class="folio">Chế độ Thư tay · Chỉ có chữ</span>
                <p class="empty-letter-note">Bạn có thể thêm ảnh hoặc video bất cứ lúc nào nếu muốn.</p>
              </div>
              <label class="add-inline-btn">
                + Thêm ảnh / video
                <input type="file" accept="image/*,video/mp4,video/webm,video/quicktime" multiple data-add-to-album="${escapeHtml(p.id)}" hidden />
              </label>
            </div>
          </section>`
        : `<section class="memory-gallery-section chapter" id="album-photos">
            <div class="memory-gallery-head">
              <div>
                <span class="folio">Bộ sưu tập · ${escapeHtml(sectionLabel)}</span>
                <h2>Khoảnh khắc trong album</h2>
              </div>
              ${
                isOwner
                  ? `<label class="add-inline-btn">
                      + Thêm ảnh / video
                      <input type="file" accept="image/*,video/mp4,video/webm,video/quicktime" multiple data-add-to-album="${escapeHtml(p.id)}" hidden />
                    </label>`
                  : p.allowPhotoReuse !== false
                    ? `<a href="#post" class="add-inline-btn">+ Dùng lại ảnh ở trang đăng bài</a>`
                    : ''
              }
            </div>
            <div class="memory-grid">
              ${gallery
                .map((item, idx) => {
                  const type = inferMediaType(item)
                  const isVid = isVideoLikeType(type)
                  const safeSrc = escapeHtml(sanitizeUrl(item.src || ''))
                  const safePoster = escapeHtml(sanitizeUrl(getMediaPosterSrc(item) || ''))
                  const safeCap = escapeHtml(item.caption || (isVid ? `Video ${idx + 1}` : `Khoảnh khắc ${idx + 1}`))
                  const safeAlt = escapeHtml(item.alt || item.caption || p.title)
                  const removeBtn =
                    isOwner && gallery.length >= 1
                      ? `<button type="button" class="photo-remove-btn" data-remove-photo="${idx}" data-album-id="${escapeHtml(p.id)}">${isVid ? 'Xóa video' : 'Xóa ảnh'}</button>`
                      : ''
                  if (type === 'embed') {
                    return `<figure class="memory-card is-video-card" data-enter>
                      <div class="memory-embed-box" data-embed-box>
                        ${safePoster ? `<img src="${safePoster}" alt="${safeAlt}" loading="lazy" />` : '<div class="memory-video-slate" aria-hidden="true"></div>'}
                        <button type="button" class="memory-embed-play" data-play-embed="${safeSrc}" data-embed-title="${safeAlt}" aria-label="Phát video ${safeCap}">
                          <span class="memory-play-circle" aria-hidden="true">▶</span>
                          <span>Phát video YouTube</span>
                        </button>
                      </div>
                      <div class="memory-card-foot">
                        <figcaption>${safeCap}</figcaption>
                        ${removeBtn}
                      </div>
                    </figure>`
                  }
                  if (type === 'video') {
                    return `<figure class="memory-card is-video-card" data-enter>
                      <div class="memory-video-box">
                        <video src="${safeSrc}"${safePoster ? ` poster="${safePoster}"` : ''} controls playsinline webkit-playsinline preload="metadata" aria-label="${safeAlt}"></video>
                      </div>
                      <div class="memory-card-foot">
                        <figcaption>${safeCap}</figcaption>
                        ${removeBtn}
                      </div>
                    </figure>`
                  }
                  return `<figure class="memory-card" data-enter>
                    <button type="button" class="zoom" aria-label="Phóng to ảnh ${escapeHtml(item.caption || p.title)}" data-photo-name="${escapeHtml(item.caption || p.title)}">
                      <img src="${safeSrc}" alt="${safeAlt}" loading="lazy" />
                      <span aria-hidden="true">+</span>
                    </button>
                    <div class="memory-card-foot">
                      <figcaption>${safeCap}</figcaption>
                      ${removeBtn}
                    </div>
                  </figure>`
                })
                .join('')}
            </div>
          </section>`

    return `
      <section class="chapter album-hero-story${isTextOnly ? ' is-text-only-story' : ''}">
        <div class="album-lead" data-enter>${escapeHtml(p.lead || p.title)}</div>
        <div class="album-story-col" data-enter>
          ${formatStoryParagraphs(p.story || '')}
          ${p.detail ? formatStoryParagraphs(p.detail) : ''}
        </div>
      </section>

      <section class="chapter">
        ${albumLegend(p, helpers)}
      </section>

      ${p.quote ? `<blockquote class="album-quote" data-enter>“${escapeHtml(p.quote)}”</blockquote>` : ''}

      ${frameLabHtml}

      ${gallerySectionHtml}
    `
  }

  function interview() {
    return `<section class="conversation">
      <div class="running folio"><span>Tản mạn nhỏ</span><span>Ba điều muốn giữ</span><span>Lưu Kỷ Niệm</span></div>
      <h2 data-enter>Điều gì xứng đáng được lưu lại?</h2>
      <div class="answers">
        <h3>Một bức ảnh đẹp với tụi mình là gì?</h3>
        <p class="copy">Không nhất thiết phải nét căng hay tạo dáng hoàn hảo. Chỉ cần khi mở lại sau vài năm, mình vẫn nhớ ngay mùi cà phê buổi sáng hôm đó, làn gió se lạnh, hoặc tiếng cười giòn tan của cả nhà.</p>
        <h3>Vì sao lại chia thành ba ngăn: Bản thân, Cặp đôi và Gia đình?</h3>
        <p class="copy">Vì cuộc sống đẹp nhất khi có đủ cả ba nhịp điệu ấy: có những khoảng lặng cho riêng mình, có hành trình ấm áp cùng người thương, và luôn có mái nhà đầy ắp yêu thương để quay về.</p>
      </div>
      <blockquote data-enter>“Mỗi bức ảnh là một cách nói rằng khoảnh khắc này đã từng thật đẹp.”</blockquote>
      <div class="answers">
        <h3>Cuốn sổ này lưu ảnh như thế nào?</h3>
        <p class="copy">Ảnh, video và nhạc nền được quản lý qua tầng lưu trữ chuẩn hóa — ưu tiên lưu trữ trên Cloudflare R2 (kèm chế độ cục bộ khi cần) và hỗ trợ mã hóa AES-GCM riêng tư ngay trên trình duyệt.</p>
      </div>
    </section>`
  }

  function sunday({ images, photo, jump, items = null, sampleMode = true }) {
    if (!sampleMode) {
      const realItems = Array.isArray(items) ? items.filter((it) => it && it.src).slice(0, 3) : []
      if (!realItems.length) return ''
      const slotClasses = ['breakfast', 'outside', 'vinyl']
      return `<section class="sunday">
        <div class="running folio"><span>Cuộn phim</span><span>Khoảnh khắc thật</span><span>Lưu Kỷ Niệm</span></div>
        <h2 class="steps" data-enter><span>Một vài</span> <span>khoảnh khắc</span> <span>đáng nhớ</span></h2>
        <div class="diary">
          ${realItems
            .map((item, idx) => {
              const cls = slotClasses[idx] || ''
              const caption = item.caption || item.title || `Khoảnh khắc 0${idx + 1}`
              const href = sanitizeUrl(item.href || '#work', '#work')
              const storyText = item.story || ''
              const figHtml = `<figure class="${cls}" data-enter>
                <a class="zoom" href="${escapeHtml(href)}" aria-label="Mở album ${escapeHtml(item.title || caption)}">
                  <img src="${escapeHtml(sanitizeUrl(item.src))}" alt="${escapeHtml(item.alt || caption)}" loading="lazy" decoding="async" /><span aria-hidden="true">→</span>
                </a>
                <figcaption><a href="${escapeHtml(href)}">${escapeHtml(caption)}</a></figcaption>
              </figure>`
              if (idx === 0 && storyText) {
                return `${figHtml}<p class="copy">${escapeHtml(storyText)}</p>`
              }
              return figHtml
            })
            .join('')}
          <div>
            <p class="copy">Chạm vào từng bức ảnh để mở đúng câu chuyện đầy đủ, hoặc thêm kỷ niệm mới vào cuộn phim của bạn.</p>
            <a href="#post" class="action">Đăng thêm kỷ niệm mới ${jump}</a>
          </div>
        </div>
      </section>`
    }
    return `<section class="sunday">
      <div class="running folio"><span>Cuộn phim</span><span>Một ngày nghỉ</span><span>Việt Nam</span></div>
      <h2 class="steps" data-enter><span>Một ngày</span> <span>chậm rãi</span> <span>và ấm áp</span></h2>
      <div class="diary">
        ${photo(images.p19, 'Đôi tay cầm ly cà phê mang đi và cuốn tạp chí ảnh dưới nắng ấm.', '08:20 / Cà phê & tạp chí', 'breakfast')}
        <p class="copy">Sáng mở cửa đón nắng, chậm rãi uống ly cà phê ấm bên cuốn tạp chí yêu thích. Những khoảng lặng dịu dàng luôn khiến cả tuần trở nên nhẹ nhàng hơn.</p>
        ${photo(images.p25, 'Chiếc xe đạp xám dựng yên trên bãi cát lúc hoàng hôn pastel.', '17:50 / Chiều ra biển đón gió', 'outside')}
        ${photo(images.p24, 'Bạn trẻ đeo tai nghe đỏ ngồi yên bên bàn gỗ trong góc quán ngập nắng.', '20:10 / Nghe lại giai điệu quen', 'vinyl')}
        <div>
          <p class="copy">Tối về ngồi lại bên bàn gỗ, đeo tai nghe nghe lại danh sách nhạc của đêm diễn cũ rồi lật giở từng tấm ảnh vừa chụp. Một ngày bình thường mà trọn vẹn đến lạ.</p>
          <a href="#post" class="action">Đăng thêm kỷ niệm mới ${jump}</a>
        </div>
      </div>
    </section>`
  }

  return { albumLegend, albumStoryBody, interview, sunday }
}
