import { copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'

const root = process.cwd()
const distDir = join(root, 'dist')

const allowedExt = /\.(?:js|css|json|svg|webp|jpg|jpeg|png|woff2)$/i
const moduleDirs = ['config', 'core', 'storage', 'features', 'styles']

async function copyDirRecursive(srcDir, destDir) {
  let count = 0
  let entries = []
  try {
    entries = await readdir(srcDir)
  } catch {
    return 0
  }
  await mkdir(destDir, { recursive: true })
  for (const name of entries) {
    if (name.startsWith('.')) continue
    const srcPath = join(srcDir, name)
    const destPath = join(destDir, name)
    const info = await stat(srcPath)
    if (info.isDirectory()) {
      count += await copyDirRecursive(srcPath, destPath)
    } else if (allowedExt.test(name) && !/\.test\.js$/i.test(name)) {
      await copyFile(srcPath, destPath)
      count += 1
    }
  }
  return count
}

await rm(distDir, { recursive: true, force: true })
await mkdir(distDir, { recursive: true })

const entries = await readdir(root)
const staticFiles = entries.filter((name) =>
  /^(?:index\.html|mark\.svg|firebase-applet-config\.json|[\w-]+\.(?:css|js))$/.test(name),
)

await Promise.all(staticFiles.map((file) => copyFile(join(root, file), join(distDir, file))))

let moduleFiles = 0
for (const dir of moduleDirs) {
  moduleFiles += await copyDirRecursive(join(root, dir), join(distDir, dir))
}

const srcImgDir = join(root, 'src', 'assets', 'images')
let copiedImages = 0
try {
  const images = await readdir(srcImgDir)
  const validImages = images.filter((name) => /^[\w-]+\.(?:webp|jpg|jpeg|png)$/i.test(name))
  if (validImages.length) {
    const destImgDir = join(distDir, 'src', 'assets', 'images')
    await mkdir(destImgDir, { recursive: true })
    await Promise.all(validImages.map((img) => copyFile(join(srcImgDir, img), join(destImgDir, img))))
    copiedImages = validImages.length
  }
} catch {
  // No local generated images directory
}

const picDir = join(root, 'pic')
let copiedPicFiles = 0
try {
  const pics = await readdir(picDir)
  const validPics = pics.filter((name) => /^[\w-]+\.(?:webp|jpg|jpeg|png|svg)$/i.test(name))
  if (validPics.length) {
    const destPicDir = join(distDir, 'pic')
    await mkdir(destPicDir, { recursive: true })
    await Promise.all(validPics.map((img) => copyFile(join(picDir, img), join(destPicDir, img))))
    copiedPicFiles = validPics.length
  }
} catch {
  // No pic directory
}

console.log(
  `Built static site to dist/ (${staticFiles.length} root files, ${moduleFiles} module files, ${copiedImages} images, ${copiedPicFiles} pic assets)`,
)
