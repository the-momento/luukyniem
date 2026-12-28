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

const server = createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' })
    res.end()
    return
  }

  let pathname = '/'
  try {
    pathname = new URL(req.url || '/', 'http://localhost').pathname
  } catch {
    res.writeHead(400)
    res.end()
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
    const data = await readFile(targetPath)
    res.writeHead(200, {
      'Content-Type': contentTypes[extname(file)] || 'application/octet-stream',
      'Content-Length': data.byteLength,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Robots-Tag': 'noindex, nofollow',
    })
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
