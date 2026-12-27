import assert from 'node:assert/strict'
import { access } from 'node:fs/promises'
import test from 'node:test'
import {
  BRAND_SLOGAN,
  HOLIDAY_DEFINITIONS,
  convertSolarToLunar,
  getVietnamDateParts,
  resolveHolidaySplash,
} from './lunar.js'

test('Solar to Lunar conversion matches known Vietnamese Tet, Vu Lan, and Mid-Autumn dates', () => {
  // Tết Nguyên Đán 2024: 10/02/2024 = 01/01 ÂL
  assert.deepEqual(convertSolarToLunar(10, 2, 2024), { day: 1, month: 1, year: 2024, leap: false })
  // Tết Nguyên Đán 2025: 29/01/2025 = 01/01 ÂL (28/01/2025 = 29 tháng Chạp)
  assert.deepEqual(convertSolarToLunar(28, 1, 2025), { day: 29, month: 12, year: 2024, leap: false })
  assert.deepEqual(convertSolarToLunar(29, 1, 2025), { day: 1, month: 1, year: 2025, leap: false })
  // Vu Lan 2025: 06/09/2025 = 15/07 ÂL
  assert.deepEqual(convertSolarToLunar(6, 9, 2025), { day: 15, month: 7, year: 2025, leap: false })
  // Trung Thu 2025: 06/10/2025 = 15/08 ÂL (năm có tháng 6 nhuận)
  assert.deepEqual(convertSolarToLunar(6, 10, 2025), { day: 15, month: 8, year: 2025, leap: false })
  // Tết Nguyên Đán 2026: 17/02/2026 = 01/01 ÂL
  assert.deepEqual(convertSolarToLunar(17, 2, 2026), { day: 1, month: 1, year: 2026, leap: false })
  // Vu Lan 2026: 27/08/2026 = 15/07 ÂL
  assert.deepEqual(convertSolarToLunar(27, 8, 2026), { day: 15, month: 7, year: 2026, leap: false })
  // Trung Thu 2026: 25/09/2026 = 15/08 ÂL
  assert.deepEqual(convertSolarToLunar(25, 9, 2026), { day: 15, month: 8, year: 2026, leap: false })
  // Tết Nguyên Đán 2027: 06/02/2027 = 01/01 ÂL
  assert.deepEqual(convertSolarToLunar(6, 2, 2027), { day: 1, month: 1, year: 2027, leap: false })
})

test('Vietnam timezone date helper shifts UTC properly to Asia/Ho_Chi_Minh', () => {
  // 2026-12-31T18:30:00Z is 2027-01-01 01:30 in Vietnam (+7)
  const parts = getVietnamDateParts(new Date('2026-12-31T18:30:00Z'))
  assert.deepEqual(parts, { day: 1, month: 1, year: 2027 })
})

test('All 18 Vietnamese holiday windows + default day resolve to exact expected ids and pic/ assets', () => {
  const cases = [
    [{ day: 30, month: 12, year: 2026 }, 'tet-duong-lich', './pic/tet-duong-lich.jpg'],
    [{ day: 1, month: 1, year: 2027 }, 'tet-duong-lich', './pic/tet-duong-lich.jpg'],
    [{ day: 3, month: 1, year: 2027 }, 'tet-duong-lich', './pic/tet-duong-lich.jpg'],
    [{ day: 12, month: 2, year: 2025 }, 'valentine', './pic/valentine.jpg'],
    [{ day: 14, month: 2, year: 2025 }, 'valentine', './pic/valentine.jpg'],
    [{ day: 12, month: 2, year: 2026 }, 'tet-nguyen-dan', './pic/tet-nguyen-dan.jpg', 0.1], // 25 tháng Chạp ưu tiên Tết Nguyên Đán
    [{ day: 8, month: 3, year: 2026 }, 'quoc-te-phu-nu', './pic/quoc-te-phu-nu.jpg'],
    [{ day: 20, month: 3, year: 2026 }, 'quoc-te-hanh-phuc', './pic/quoc-te-hanh-phuc.jpg'],
    [{ day: 28, month: 4, year: 2026 }, 'giai-phong-30-4', './pic/giai-phong-30-4.jpg'],
    [{ day: 30, month: 4, year: 2026 }, 'giai-phong-30-4', './pic/giai-phong-30-4.jpg'],
    [{ day: 1, month: 5, year: 2026 }, 'quoc-te-lao-dong', './pic/quoc-te-lao-dong.jpg'],
    [{ day: 2, month: 5, year: 2026 }, 'quoc-te-lao-dong', './pic/quoc-te-lao-dong.jpg'],
    [{ day: 19, month: 5, year: 2026 }, 'sinh-nhat-bac', './pic/sinh-nhat-bac.jpg'],
    [{ day: 31, month: 5, year: 2026 }, 'quoc-te-thieu-nhi', './pic/quoc-te-thieu-nhi.jpg'],
    [{ day: 1, month: 6, year: 2026 }, 'quoc-te-thieu-nhi', './pic/quoc-te-thieu-nhi.jpg'],
    [{ day: 28, month: 6, year: 2026 }, 'gia-dinh-vn', './pic/gia-dinh-vn.jpg'],
    [{ day: 27, month: 7, year: 2026 }, 'thuong-binh-liet-si', './pic/thuong-binh-liet-si.jpg'],
    [{ day: 24, month: 8, year: 2026 }, 'le-vu-lan', './pic/le-vu-lan.jpg'], // 12/07 ÂL 2026
    [{ day: 27, month: 8, year: 2026 }, 'le-vu-lan', './pic/le-vu-lan.jpg'], // 15/07 ÂL 2026
    [{ day: 30, month: 8, year: 2026 }, 'quoc-khanh-2-9', './pic/quoc-khanh-2-9.jpg'],
    [{ day: 2, month: 9, year: 2026 }, 'quoc-khanh-2-9', './pic/quoc-khanh-2-9.jpg'],
    [{ day: 4, month: 9, year: 2026 }, 'quoc-khanh-2-9', './pic/quoc-khanh-2-9.jpg'],
    [{ day: 22, month: 9, year: 2026 }, 'trung-thu', './pic/trung-thu.jpg'], // 12/08 ÂL 2026
    [{ day: 25, month: 9, year: 2026 }, 'trung-thu', './pic/trung-thu.jpg'], // 15/08 ÂL 2026
    [{ day: 20, month: 10, year: 2026 }, 'phu-nu-vn-20-10', './pic/phu-nu-vn-20-10.jpg'],
    [{ day: 20, month: 11, year: 2026 }, 'nha-giao-20-11', './pic/nha-giao-20-11.jpg'],
    [{ day: 24, month: 11, year: 2026 }, 'ngay-van-hoa-vn', './pic/ngay-van-hoa-vn.jpg'],
    [{ day: 25, month: 12, year: 2026 }, 'giang-sinh', './pic/giang-sinh.jpg'],
    [{ day: 15, month: 4, year: 2026 }, 'default', './pic/default.jpg'],
  ]

  for (const [dateObj, expectedId, expectedImg, randomValue] of cases) {
    const res = resolveHolidaySplash(
      dateObj,
      typeof randomValue === 'number' ? { randomValue } : undefined,
    )
    assert.equal(res.id, expectedId, `Expected ${expectedId} for ${dateObj.day}/${dateObj.month}/${dateObj.year}`)
    assert.equal(res.image, expectedImg)
    assert.equal(res.slogan, BRAND_SLOGAN)
  }

  // Tết Nguyên Đán 2026: 25 tháng Chạp (12/02/2026) -> Mùng 6 Tết (22/02/2026) with alternating images
  const tetPeach = resolveHolidaySplash({ day: 17, month: 2, year: 2026 }, { randomValue: 0.1 })
  const tetApricot = resolveHolidaySplash({ day: 17, month: 2, year: 2026 }, { randomValue: 0.9 })
  assert.equal(tetPeach.id, 'tet-nguyen-dan')
  assert.equal(tetPeach.image, './pic/tet-nguyen-dan.jpg')
  assert.equal(tetApricot.id, 'tet-nguyen-dan')
  assert.equal(tetApricot.image, './pic/tet-nguyen-dan1.jpg')

  // Verify day after Mùng 6 Tết (23/02/2026 = Mùng 7) returns default
  assert.equal(resolveHolidaySplash({ day: 23, month: 2, year: 2026 }).id, 'default')
  // Verify exact 18 holiday definitions (+1 default)
  assert.equal(HOLIDAY_DEFINITIONS.length, 18)
})

test('Every image referenced by holiday splash rules exists in pic/', async () => {
  const paths = new Set(['./pic/default.jpg', './pic/anh1.jpg', './pic/anh2.jpg'])
  for (const def of HOLIDAY_DEFINITIONS) {
    if (def.image) paths.add(def.image)
    if (Array.isArray(def.images)) def.images.forEach((p) => paths.add(p))
  }
  assert.equal(paths.size, 22)
  for (const p of paths) {
    await access(p.replace(/^\.\//, ''))
  }
})
