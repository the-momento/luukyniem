// Cấu hình trung tâm danh sách các tính năng (plugins) được kích hoạt trong Lưu Kỷ Niệm.
// Chỉ cần xóa/thêm tên trong ENABLED_FEATURES để bật hoặc tắt tính năng mà không làm sập trang.
// Toàn bộ đường dẫn đều dùng dạng tương đối (./...) để tương thích GitHub Pages.

export const ENABLED_FEATURES = [
  'letters',
  'projects',
  'themes',
  'grids',
  'editorial',
  'proofs',
  'spreads',
  'circle',
  'studio',
  'auth',
  'legal',
  'splash',
  'tiktok-view',
  'tour',
  'portfolio',
]

export const FEATURE_MANIFEST = {
  letters: {
    entry: './features/letters/letters.js',
    styles: [],
    optional: false,
  },
  projects: {
    entry: './features/projects/projects.js',
    styles: [],
    optional: false,
  },
  themes: {
    entry: './features/themes/themes.js',
    styles: ['./features/themes/themes.css'],
    optional: true,
  },
  grids: {
    entry: './features/grids/grids.js',
    styles: ['./features/grids/grids.css'],
    optional: true,
  },
  editorial: {
    entry: './features/editorial/editorial.js',
    styles: ['./features/editorial/editorial.css'],
    optional: true,
  },
  proofs: {
    entry: './features/proofs/proofs.js',
    styles: ['./features/proofs/proofs.css'],
    optional: true,
  },
  spreads: {
    entry: './features/spreads/spreads.js',
    styles: ['./features/spreads/spreads.css'],
    optional: true,
  },
  circle: {
    entry: './features/circle/circle.js',
    styles: [],
    optional: true,
  },
  studio: {
    entry: './features/studio/studio.js',
    styles: [],
    optional: true,
  },
  auth: {
    entry: './features/auth/auth.js',
    styles: ['./features/auth/auth.css'],
    optional: false,
  },
  legal: {
    entry: './features/legal/legal.js',
    styles: ['./features/legal/legal.css'],
    optional: false,
  },
  splash: {
    entry: './features/splash/splash.js',
    styles: [],
    optional: true,
  },
  'tiktok-view': {
    entry: './features/tiktok-view/tiktok-view.js',
    styles: ['./features/tiktok-view/tiktok-view.css'],
    optional: true,
  },
  tour: {
    entry: './features/tour/tour.js',
    styles: ['./features/tour/tour.css'],
    optional: true,
  },
  portfolio: {
    entry: './features/portfolio/portfolio.js',
    styles: [],
    optional: false,
  },
}

/**
 * Lấy danh sách khai báo hợp lệ theo đúng thứ tự trong ENABLED_FEATURES.
 * @param {string[]} [featureList]
 * @param {Record<string, { entry: string, styles?: string[], optional?: boolean }>} [manifest]
 */
export function resolveFeaturePlan(featureList = ENABLED_FEATURES, manifest = FEATURE_MANIFEST) {
  const seen = new Set()
  const plan = []
  for (const rawName of Array.isArray(featureList) ? featureList : []) {
    const name = String(rawName || '').trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    const def = manifest[name]
    if (!def || !def.entry) continue
    plan.push({
      name,
      entry: def.entry,
      styles: Array.isArray(def.styles) ? def.styles : [],
      optional: def.optional !== false,
    })
  }
  return plan
}
