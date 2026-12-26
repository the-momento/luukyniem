// Bộ nạp tự động (Feature Loader) dùng Dynamic Import & tự chèn <link rel="stylesheet">.
// Khi xóa tên tính năng khỏi config/features.js hoặc xóa file module, trang vẫn chạy an toàn.

import { ENABLED_FEATURES, FEATURE_MANIFEST, resolveFeaturePlan } from '../config/features.js'

const injectedStyles = new Set()

function ensureStylesheet(href) {
  const cleanHref = String(href || '').trim()
  if (!cleanHref || typeof document === 'undefined') return Promise.resolve(false)
  if (injectedStyles.has(cleanHref)) return Promise.resolve(true)
  const existing = [...document.querySelectorAll('link[rel="stylesheet"]')].find(
    (link) => link.getAttribute('href') === cleanHref,
  )
  if (existing) {
    injectedStyles.add(cleanHref)
    return Promise.resolve(true)
  }
  return new Promise((resolve) => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = cleanHref
    link.dataset.featureStyle = cleanHref
    link.addEventListener(
      'load',
      () => {
        injectedStyles.add(cleanHref)
        resolve(true)
      },
      { once: true },
    )
    link.addEventListener(
      'error',
      () => {
        resolve(false)
      },
      { once: true },
    )
    document.head.appendChild(link)
  })
}

function resolveModuleUrl(entry) {
  const raw = String(entry || '').trim()
  if (!raw) return raw
  if (raw.startsWith('./') && typeof document !== 'undefined' && document.baseURI) {
    return new URL(raw, document.baseURI).href
  }
  if (raw.startsWith('./')) {
    return `../${raw.slice(2)}`
  }
  return raw
}

export async function loadFeatures(context, options = {}) {
  const featureList = options.features ?? ENABLED_FEATURES
  const manifest = options.manifest ?? FEATURE_MANIFEST
  const importer = options.importer ?? ((path) => import(resolveModuleUrl(path)))
  const styleLoader = options.styleLoader ?? ensureStylesheet

  const plan = resolveFeaturePlan(featureList, manifest)
  const loaded = []
  const failed = []

  for (const item of plan) {
    try {
      for (const cssPath of item.styles) {
        await styleLoader(cssPath)
      }
      const mod = await importer(item.entry)
      let api = mod?.default && typeof mod.default === 'object' ? mod.default : mod

      if (typeof mod?.register === 'function') {
        const regResult = await mod.register(context)
        if (regResult && typeof regResult === 'object') api = { ...api, ...regResult }
      }
      if (typeof mod?.init === 'function') {
        const initResult = await mod.init(context)
        if (initResult && typeof initResult === 'object') api = { ...api, ...initResult }
      }

      context.registerFeature(item.name, api)
      loaded.push(item.name)
    } catch (err) {
      failed.push({
        name: item.name,
        entry: item.entry,
        reason: err instanceof Error ? err.message : String(err),
      })
      if (typeof context.emit === 'function') {
        context.emit('feature:skipped', { name: item.name, error: err })
      }
    }
  }

  context.state.loadedFeatures = loaded
  context.state.failedFeatures = failed

  return { loaded, failed }
}
