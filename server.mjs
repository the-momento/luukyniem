import { createServer } from 'node:http'
import { access, readFile } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
}

const allowedFilePattern =
  /^(?:index\.html|mark\.svg|firebase-applet-config\.json|[\w-]+\.(?:css|js)|(?:config|core|storage|features|styles)(?:\/[\w-]+)+\.(?:js|css)|(?:src\/assets\/)?images\/[\w-]+\.(?:webp|jpg|jpeg|png)|pic\/[\w-]+\.(?:webp|jpg|jpeg|png|svg)|fonts\/[\w-]+\.woff2)$/

const rootDir = resolve(process.cwd())
const distDir = resolve(rootDir, 'dist')

async function resolveBaseDir() {
  if (process.env.NODE_ENV === 'production') {
    try {
      await access(join(distDir, 'index.html'))
      return distDir
    } catch {
      return rootDir
    }
  }
  return rootDir
}

const baseDir = await resolveBaseDir()
const port = Number(process.env.PORT || 3000)
const host = '0.0.0.0'

let firebaseProjectId = ''
let firebaseDbId = '(default)'
try {
  const cfgRaw = await readFile(join(rootDir, 'firebase-applet-config.json'), 'utf8')
  const cfg = JSON.parse(cfgRaw)
  firebaseProjectId = String(cfg?.projectId || '').trim()
  const rawDb = String(cfg?.firestoreDatabaseId || '').trim()
  if (rawDb) firebaseDbId = rawDb
} catch {
  firebaseProjectId = ''
}

const OG_CACHE_TTL_MS = 5 * 60 * 1000
const OG_NEGATIVE_CACHE_TTL_MS = 30 * 1000
const OG_CACHE_MAX = 200
const OG_RATE_WINDOW_MS = 60 * 1000
const OG_RATE_MAX = 30
const OG_RATE_MAX_IPS = 1000
const ogCache = new Map()
const ogInFlight = new Map()
const ogRateMap = new Map()
const SAFE_ALBUM_ID_RE = /^[a-zA-Z0-9_-]{3,128}$/
const ALLOWED_OG_HOSTS = new Set(['luukyniem.com', 'www.luukyniem.com', 'localhost', '127.0.0.1'])
const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self' https://www.gstatic.com https://apis.google.com https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://www.gstatic.com https://luukyniem-r2.the-momento.workers.dev https://media.luukyniem.com https://challenges.cloudflare.com https://*.workers.dev wss://*.firebaseio.com; frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://challenges.cloudflare.com; object-src 'none'; base-uri 'self'; form-action 'self'"
const PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'

function getClientIp(req) {
  const fwd = String(req?.headers?.['x-forwarded-for'] || '').split(',')[0].trim()
  return (fwd || String(req?.socket?.remoteAddress || 'unknown')).slice(0, 64)
}

function allowOgLookup(ip) {
  const now = Date.now()
  if (ogRateMap.size >= OG_RATE_MAX_IPS) {
    for (const [k, v] of ogRateMap.entries()) {
      if (v.resetAt <= now) ogRateMap.delete(k)
    }
    if (ogRateMap.size >= OG_RATE_MAX_IPS) {
      const firstKey = ogRateMap.keys().next().value
      if (firstKey !== undefined) ogRateMap.delete(firstKey)
    }
  }
  const entry = ogRateMap.get(ip)
  if (!entry || entry.resetAt <= now) {
    ogRateMap.set(ip, { count: 1, resetAt: now + OG_RATE_WINDOW_MS })
    return true
  }
  if (entry.count >= OG_RATE_MAX) return false
  entry.count += 1
  return true
}

function resolveSafeOgOrigin(req) {
  const rawHost = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || 'luukyniem.com')
    .split(',')[0]
    .trim()
    .toLowerCase()
  const hostNoPort = rawHost.replace(/:\d+$/, '')
  const isAllowed = ALLOWED_OG_HOSTS.has(hostNoPort) || hostNoPort.endsWith('.run.app')
  if (!isAllowed) return 'https://luukyniem.com'
  const isLocal = hostNoPort === 'localhost' || hostNoPort === '127.0.0.1'
  const proto = isLocal ? 'http' : 'https'
  return `${proto}://${rawHost}`
}

function escapeAttr(val) {
  return String(val || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function getFsString(fields, key) {
  const v = fields?.[key]
  return typeof v?.stringValue === 'string' ? v.stringValue.trim() : ''
}

function getFsCoverUrl(fields) {
  const coverUrl = fields?.coverMedia?.mapValue?.fields?.url?.stringValue
  if (typeof coverUrl === 'string' && /^https?:\/\//i.test(coverUrl.trim())) {
    return coverUrl.trim()
  }
  const galleryArr = fields?.gallery?.arrayValue?.values
  if (Array.isArray(galleryArr)) {
    for (const item of galleryArr) {
      const f = item?.mapValue?.fields
      const s = f?.src?.stringValue || f?.media?.mapValue?.fields?.url?.stringValue || ''
      if (typeof s === 'string' && /^https?:\/\//i.test(s.trim())) {
        return s.trim()
      }
    }
  }
  return ''
}

async function fetchPublicAlbumOg(albumId) {
  if (!firebaseProjectId || !SAFE_ALBUM_ID_RE.test(albumId)) return null
  const now = Date.now()
  const cached = ogCache.get(albumId)
  if (cached && cached.expiresAt > now) {
    return cached.data
  }
  const pending = ogInFlight.get(albumId)
  if (pending) return pending

  const job = (async () => {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodeURIComponent(firebaseDbId)}/documents/albums/${encodeURIComponent(albumId)}`
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 2000)
    let result = null
    try {
      const resp = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
      if (resp.ok) {
        const doc = await resp.json()
        const fields = doc?.fields || {}
        const category = getFsString(fields, 'category')
        const shareMode = getFsString(fields, 'shareMode')
        const status = getFsString(fields, 'status')
        if (category !== 'solo' && shareMode !== 'private' && status !== 'trash') {
          const title = getFsString(fields, 'title')
          const lead = getFsString(fields, 'lead')
          const story = getFsString(fields, 'story')
          const ownerDisplay = getFsString(fields, 'ownerDisplay')
          const image = getFsCoverUrl(fields)
          if (title) {
            const descRaw = lead || story.slice(0, 155) || (ownerDisplay ? `Thiệp kỷ niệm từ ${ownerDisplay} trên Lưu Kỷ Niệm.` : 'Mở xem trang kỷ niệm trên Lưu Kỷ Niệm.')
            result = {
              title: title.slice(0, 80),
              description: descRaw.slice(0, 180),
              image: image || '',
            }
          }
        }
      }
    } catch {
      result = null
    } finally {
      clearTimeout(timer)
    }
    if (ogCache.size >= OG_CACHE_MAX) {
      const firstKey = ogCache.keys().next().value
      if (firstKey !== undefined) ogCache.delete(firstKey)
    }
    const ttl = result ? OG_CACHE_TTL_MS : OG_NEGATIVE_CACHE_TTL_MS
    ogCache.set(albumId, { data: result, expiresAt: Date.now() + ttl })
    return result
  })()

  ogInFlight.set(albumId, job)
  try {
    return await job
  } finally {
    ogInFlight.delete(albumId)
  }
}

function injectDynamicOg(html, req, albumId, og) {
  const safeTitle = escapeAttr(`${og.title} — Lưu Kỷ Niệm`)
  const safeDesc = escapeAttr(og.description)
  const origin = resolveSafeOgOrigin(req)
  const pageUrl = `${origin}/?id=${encodeURIComponent(albumId)}`
  const safeUrl = escapeAttr(pageUrl)
  let out = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(/<meta\s+name="description"[\s\S]*?\/>/i, `<meta name="description" content="${safeDesc}" />`)
    .replace(/<meta\s+property="og:url"[\s\S]*?\/>/i, `<meta property="og:url" content="${safeUrl}" />`)
    .replace(/<meta\s+property="og:title"[\s\S]*?\/>/i, `<meta property="og:title" content="${safeTitle}" />`)
    .replace(/<meta\s+property="og:description"[\s\S]*?\/>/i, `<meta property="og:description" content="${safeDesc}" />`)
  if (og.image) {
    const safeImg = escapeAttr(og.image)
    out = out.replace(/<meta\s+property="og:image"[\s\S]*?\/>/i, `<meta property="og:image" content="${safeImg}" />`)
  }
  if (!/name="twitter:card"/i.test(out)) {
    out = out.replace('</head>', '    <meta name="twitter:card" content="summary_large_image" />\n  </head>')
  }
  return out
}

const server = createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' })
    res.end()
    return
  }

  const rawReqUrl = String(req.url || '/')
  const normalizedReqUrl = rawReqUrl.replace(/^\/+/, '/')
  let parsedUrl
  try {
    parsedUrl = new URL(normalizedReqUrl, 'http://localhost')
  } catch {
    res.writeHead(400)
    res.end()
    return
  }
  const pathname = parsedUrl.pathname
  let decodedPathname = pathname
  try {
    decodedPathname = decodeURIComponent(pathname)
  } catch {
    res.writeHead(400, { 'Cache-Control': 'no-store' })
    res.end()
    return
  }
  const cleanPath = decodedPathname.toLowerCase().replace(/\/+/g, '/').replace(/\/+$/, '') || '/'
  if (/^\/(?:admin(?:\.html)?|quantri99)(?:\/|$)/.test(cleanPath)) {
    const body404 = Buffer.from('404 Not Found', 'utf8')
    res.writeHead(404, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Length': body404.byteLength,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
    })
    res.end(req.method === 'HEAD' ? undefined : body404)
    return
  }

  const file = pathname === '/' ? 'index.html' : pathname.slice(1)
  if (!allowedFilePattern.test(file)) {
    const ext = extname(file)
    if (!ext || ext === '.html') {
      res.writeHead(302, { Location: '/', 'Cache-Control': 'no-cache' })
      res.end()
      return
    }
    res.writeHead(404)
    res.end()
    return
  }

  const targetPath = resolve(baseDir, file)
  if (!targetPath.startsWith(baseDir + sep)) {
    res.writeHead(403)
    res.end()
    return
  }

  try {
    let data = await readFile(targetPath)
    const queryId = file === 'index.html' ? String(parsedUrl.searchParams.get('id') || '').trim() : ''
    if (queryId && SAFE_ALBUM_ID_RE.test(queryId) && allowOgLookup(getClientIp(req))) {
      const og = await fetchPublicAlbumOg(queryId)
      if (og) {
        const htmlText = injectDynamicOg(data.toString('utf8'), req, queryId, og)
        data = Buffer.from(htmlText, 'utf8')
      }
    }
    const headers = {
      'Content-Type': contentTypes[extname(file)] || 'application/octet-stream',
      'Content-Length': data.byteLength,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': PERMISSIONS_POLICY,
      'X-Robots-Tag': 'noindex, nofollow',
    }
    if (file === 'index.html') {
      headers['Content-Security-Policy'] = CONTENT_SECURITY_POLICY
    }
    res.writeHead(200, headers)
    if (req.method === 'HEAD') {
      res.end()
    } else {
      res.end(data)
    }
  } catch {
    res.writeHead(404)
    res.end()
  }
})

server.listen(port, host, () => {
  console.log(`Server listening on http://${host}:${port}/`)
})
