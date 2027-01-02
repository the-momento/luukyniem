// Bộ tạo mã QR thuần JavaScript (Zero-dependency, hoạt động offline, không rò rỉ URL ra bên thứ 3).
// Hỗ trợ chế độ Byte (UTF-8), mức sửa lỗi M (ECC Level M), phiên bản 1–10 (tối đa 213 byte UTF-8).
// Tuân thủ CSP nghiêm ngặt của https://luukyniem.com (không tải script/ảnh từ domain ngoài).

const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)

;(() => {
  let x = 1
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x
    GF_LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255]
  }
})()

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0
  return GF_EXP[GF_LOG[a] + GF_LOG[b]]
}

function rsGeneratorPoly(degree) {
  let poly = new Uint8Array([1])
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1)
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j]
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i])
    }
    poly = next
  }
  return poly
}

function rsRemainder(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount)
  const buf = new Uint8Array(data.length + ecCount)
  buf.set(data)
  for (let i = 0; i < data.length; i += 1) {
    const factor = buf[i]
    if (factor !== 0) {
      for (let j = 1; j < gen.length; j += 1) {
        buf[i + j] ^= gfMul(gen[j], factor)
      }
    }
  }
  return buf.slice(data.length)
}

// Bảng cấu hình ECC Level M cho Version 1..10 (chuẩn ISO/IEC 18004)
// [version]: { totalCodewords, ecPerBlock, blocks: [[count, dataCodewords], ...], align: [...] }
const VERSION_SPECS_M = {
  1: { total: 26, ecPerBlock: 10, blocks: [[1, 16]], align: [] },
  2: { total: 44, ecPerBlock: 16, blocks: [[1, 28]], align: [6, 18] },
  3: { total: 70, ecPerBlock: 26, blocks: [[1, 44]], align: [6, 22] },
  4: { total: 100, ecPerBlock: 18, blocks: [[2, 32]], align: [6, 26] },
  5: { total: 134, ecPerBlock: 24, blocks: [[2, 43]], align: [6, 30] },
  6: { total: 172, ecPerBlock: 16, blocks: [[4, 27]], align: [6, 34] },
  7: { total: 196, ecPerBlock: 18, blocks: [[4, 31]], align: [6, 22, 38] },
  8: { total: 242, ecPerBlock: 22, blocks: [[2, 38], [2, 39]], align: [6, 24, 42] },
  9: { total: 292, ecPerBlock: 22, blocks: [[3, 36], [2, 37]], align: [6, 26, 46] },
  10: { total: 346, ecPerBlock: 26, blocks: [[4, 43], [1, 44]], align: [6, 28, 50] },
}

// Format Info bits (BCH(15,5) masked with 0x5412) cho ECC Level M (00) và mask 0..7
const FORMAT_INFO_M = [
  0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0,
]

// Version Info bits (BCH(18,6)) cho Version 7..10
const VERSION_INFO = {
  7: 0x07c94,
  8: 0x085bc,
  9: 0x09a99,
  10: 0x0a4d3,
}

function getDataCapacity(spec) {
  return spec.blocks.reduce((sum, [count, dataLen]) => sum + count * dataLen, 0)
}

function chooseVersion(byteLen) {
  for (let v = 1; v <= 10; v += 1) {
    const spec = VERSION_SPECS_M[v]
    const charCountBits = v >= 10 ? 16 : 8
    const totalBitsNeeded = 4 + charCountBits + byteLen * 8
    const capBytes = getDataCapacity(spec)
    if (totalBitsNeeded <= capBytes * 8) {
      return { version: v, spec, charCountBits, capBytes }
    }
  }
  throw new Error('Nội dung mã QR quá dài (vượt giới hạn 213 byte UTF-8).')
}

function buildCodewords(bytes, spec, charCountBits, capBytes) {
  const bits = []
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >>> i) & 1)
    }
  }

  // Mode indicator: Byte = 0100
  pushBits(0b0100, 4)
  pushBits(bytes.length, charCountBits)
  for (let i = 0; i < bytes.length; i += 1) {
    pushBits(bytes[i], 8)
  }

  const maxBits = capBytes * 8
  const termLen = Math.min(4, maxBits - bits.length)
  for (let i = 0; i < termLen; i += 1) bits.push(0)
  while (bits.length % 8 !== 0) bits.push(0)

  const data = new Uint8Array(capBytes)
  for (let i = 0; i < bits.length / 8; i += 1) {
    let b = 0
    for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i * 8 + j]
    data[i] = b
  }

  const padBytes = [0xec, 0x11]
  let idx = bits.length / 8
  let padIdx = 0
  while (idx < capBytes) {
    data[idx] = padBytes[padIdx % 2]
    idx += 1
    padIdx += 1
  }

  // Split into blocks and compute RS ECC
  const dataBlocks = []
  const ecBlocks = []
  let offset = 0
  for (const [count, len] of spec.blocks) {
    for (let c = 0; c < count; c += 1) {
      const slice = data.slice(offset, offset + len)
      offset += len
      dataBlocks.push(slice)
      ecBlocks.push(rsRemainder(slice, spec.ecPerBlock))
    }
  }

  const result = []
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length))
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const blk of dataBlocks) {
      if (i < blk.length) result.push(blk[i])
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (const blk of ecBlocks) {
      if (i < blk.length) result.push(blk[i])
    }
  }
  return new Uint8Array(result)
}

function createEmptyGrid(size) {
  return Array.from({ length: size }, () => new Uint8Array(size))
}

function setModule(modules, isFunc, r, c, val) {
  modules[r][c] = val ? 1 : 0
  isFunc[r][c] = 1
}

function placeFinder(modules, isFunc, size, row, col) {
  for (let dr = -1; dr <= 7; dr += 1) {
    for (let dc = -1; dc <= 7; dc += 1) {
      const r = row + dr
      const c = col + dc
      if (r < 0 || r >= size || c < 0 || c >= size) continue
      const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6
      const onBorder = inOuter && (dr === 0 || dr === 6 || dc === 0 || dc === 6)
      const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4
      setModule(modules, isFunc, r, c, onBorder || inCenter ? 1 : 0)
    }
  }
}

function placeAlignment(modules, isFunc, row, col) {
  for (let dr = -2; dr <= 2; dr += 1) {
    for (let dc = -2; dc <= 2; dc += 1) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc))
      setModule(modules, isFunc, row + dr, col + dc, dist !== 1 ? 1 : 0)
    }
  }
}

function reserveFunctionPatterns(version, spec, size) {
  const modules = createEmptyGrid(size)
  const isFunc = createEmptyGrid(size)

  // Finder patterns
  placeFinder(modules, isFunc, size, 0, 0)
  placeFinder(modules, isFunc, size, 0, size - 7)
  placeFinder(modules, isFunc, size, size - 7, 0)

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    setModule(modules, isFunc, 6, i, i % 2 === 0 ? 1 : 0)
    setModule(modules, isFunc, i, 6, i % 2 === 0 ? 1 : 0)
  }

  // Alignment patterns
  const align = spec.align
  for (let i = 0; i < align.length; i += 1) {
    for (let j = 0; j < align.length; j += 1) {
      if (
        (i === 0 && j === 0) ||
        (i === 0 && j === align.length - 1) ||
        (i === align.length - 1 && j === 0)
      ) {
        continue
      }
      placeAlignment(modules, isFunc, align[i], align[j])
    }
  }

  // Dark module
  setModule(modules, isFunc, 4 * version + 9, 8, 1)

  // Reserve format info areas
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      isFunc[8][i] = 1
      isFunc[i][8] = 1
    }
  }
  for (let i = 0; i < 8; i += 1) {
    isFunc[8][size - 1 - i] = 1
  }
  for (let i = 0; i < 7; i += 1) {
    isFunc[size - 1 - i][8] = 1
  }

  // Version info areas (Version >= 7)
  if (version >= 7 && VERSION_INFO[version] !== undefined) {
    const bits = VERSION_INFO[version]
    for (let i = 0; i < 18; i += 1) {
      const bit = (bits >>> i) & 1
      const a = size - 11 + (i % 3)
      const b = Math.floor(i / 3)
      setModule(modules, isFunc, a, b, bit)
      setModule(modules, isFunc, b, a, bit)
    }
  }

  return { modules, isFunc }
}

function drawFormatInfo(modules, size, maskId) {
  const bits = FORMAT_INFO_M[maskId]
  for (let i = 0; i < 15; i += 1) {
    const bit = (bits >>> i) & 1
    // Vertical left strip
    if (i < 6) modules[i][8] = bit
    else if (i < 8) modules[i + 1][8] = bit
    else modules[size - 15 + i][8] = bit

    // Horizontal top strip
    if (i < 8) modules[8][size - 1 - i] = bit
    else if (i < 9) modules[8][7] = bit
    else modules[8][14 - i] = bit
  }
}

function maskBit(maskId, r, c) {
  switch (maskId) {
    case 0:
      return (r + c) % 2 === 0
    case 1:
      return r % 2 === 0
    case 2:
      return c % 3 === 0
    case 3:
      return (r + c) % 3 === 0
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
  }
}

function placeDataBits(modules, isFunc, size, codewords) {
  let bitIdx = 0
  const totalBits = codewords.length * 8
  let upward = true

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < size; vert += 1) {
      const r = upward ? size - 1 - vert : vert
      for (let j = 0; j < 2; j += 1) {
        const c = right - j
        if (isFunc[r][c]) continue
        let val = 0
        if (bitIdx < totalBits) {
          val = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1
          bitIdx += 1
        }
        modules[r][c] = val
      }
    }
    upward = !upward
  }
}

function scorePenalty(modules, size) {
  let score = 0

  // Rule 1: Runs of 5+ same color in rows and columns
  for (let r = 0; r < size; r += 1) {
    let run = 1
    for (let c = 1; c < size; c += 1) {
      if (modules[r][c] === modules[r][c - 1]) {
        run += 1
        if (run === 5) score += 3
        else if (run > 5) score += 1
      } else {
        run = 1
      }
    }
  }
  for (let c = 0; c < size; c += 1) {
    let run = 1
    for (let r = 1; r < size; r += 1) {
      if (modules[r][c] === modules[r - 1][c]) {
        run += 1
        if (run === 5) score += 3
        else if (run > 5) score += 1
      } else {
        run = 1
      }
    }
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = modules[r][c]
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        score += 3
      }
    }
  }

  // Rule 4: Dark/light ratio balance
  let dark = 0
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (modules[r][c]) dark += 1
    }
  }
  const pct = (dark * 100) / (size * size)
  const k = Math.floor(Math.abs(pct - 50) / 5)
  score += k * 10
  return score
}

function cloneGrid(grid) {
  return grid.map((row) => new Uint8Array(row))
}

/**
 * Mã hóa chuỗi văn bản thành ma trận QR vuông (0/1).
 * @param {string} text
 * @returns {{ version: number, size: number, modules: Uint8Array[] }}
 */
export function encodeQrMatrix(text) {
  const value = String(text ?? '')
  if (!value) throw new Error('Không thể tạo mã QR từ nội dung rỗng.')
  const bytes = new TextEncoder().encode(value)
  const { version, spec, charCountBits, capBytes } = chooseVersion(bytes.length)
  const size = 17 + version * 4
  const codewords = buildCodewords(bytes, spec, charCountBits, capBytes)
  const { modules: base, isFunc } = reserveFunctionPatterns(version, spec, size)
  placeDataBits(base, isFunc, size, codewords)

  let bestMask = 0
  let bestScore = Number.POSITIVE_INFINITY
  let bestModules = base

  for (let m = 0; m < 8; m += 1) {
    const candidate = cloneGrid(base)
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (!isFunc[r][c] && maskBit(m, r, c)) {
          candidate[r][c] ^= 1
        }
      }
    }
    drawFormatInfo(candidate, size, m)
    const s = scorePenalty(candidate, size)
    if (s < bestScore) {
      bestScore = s
      bestMask = m
      bestModules = candidate
    }
  }

  return { version, size, mask: bestMask, modules: bestModules }
}

/**
 * Vẽ mã QR sắc nét lên thẻ `<canvas>`.
 */
export function drawQrToCanvas(
  canvas,
  text,
  { size = 320, quietZone = 4, darkColor = '#11110f', lightColor = '#ffffff' } = {},
) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    throw new Error('Không tìm thấy canvas để vẽ mã QR.')
  }
  const matrix = encodeQrMatrix(text)
  const totalModules = matrix.size + quietZone * 2
  const scale = Math.max(2, Math.floor(size / totalModules))
  const pixelSize = totalModules * scale
  canvas.width = pixelSize
  canvas.height = pixelSize
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = false
  ctx.fillStyle = lightColor
  ctx.fillRect(0, 0, pixelSize, pixelSize)
  ctx.fillStyle = darkColor
  for (let r = 0; r < matrix.size; r += 1) {
    for (let c = 0; c < matrix.size; c += 1) {
      if (matrix.modules[r][c]) {
        ctx.fillRect((c + quietZone) * scale, (r + quietZone) * scale, scale, scale)
      }
    }
  }
  return matrix
}

/**
 * Tạo chuỗi PNG data URL sắc nét để tải về.
 */
export function qrToPngDataUrl(text, options = {}) {
  const canvas = document.createElement('canvas')
  drawQrToCanvas(canvas, text, { size: 720, quietZone: 4, ...options })
  return canvas.toDataURL('image/png')
}

function isInAppWebView() {
  if (typeof navigator === 'undefined') return false
  const ua = String(navigator.userAgent || '')
  return /Zalo|FBAN|FBAV|FB_IAB|Messenger|Instagram|Line\/|MicroMessenger/i.test(ua)
}

function dataUrlToBlob(dataUrl) {
  const parts = String(dataUrl || '').split(',')
  if (parts.length < 2) return null
  const mimeMatch = /data:([^;]+);/.exec(parts[0])
  const mime = mimeMatch ? mimeMatch[1] : 'image/png'
  const bin = atob(parts[1])
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

function triggerAnchorDownload(href, downloadName) {
  const a = document.createElement('a')
  a.href = href
  a.download = downloadName
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  setTimeout(() => a.remove(), 200)
}

/**
 * Tải mã QR về máy dưới dạng ảnh PNG sắc nét.
 * Trên Zalo/Messenger/Instagram in-app browser ưu tiên bảng chia sẻ/lưu ảnh gốc nếu trình duyệt hỗ trợ.
 */
export function downloadQrPng(text, filename = 'luukyniem-qr.png', options = {}) {
  const safeName = filename.endsWith('.png') ? filename : `${filename}.png`
  const dataUrl = qrToPngDataUrl(text, { size: 720, quietZone: 4, ...options })
  if (typeof document === 'undefined') return dataUrl

  if (isInAppWebView() && typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File === 'function') {
    const blob = dataUrlToBlob(dataUrl)
    if (blob) {
      const file = new File([blob], safeName, { type: 'image/png' })
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: 'Mã QR Lưu Kỷ Niệm' }).catch(() => {
          triggerAnchorDownload(dataUrl, safeName)
        })
        return dataUrl
      }
    }
  }

  triggerAnchorDownload(dataUrl, safeName)
  return dataUrl
}
