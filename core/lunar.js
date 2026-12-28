// Chuyển đổi Dương lịch -> Âm lịch Việt Nam (múi giờ UTC+7, Asia/Ho_Chi_Minh)
// dựa trên thuật toán thiên văn Hồ Ngọc Đức và nhận diện 18 dịp lễ/ngày bình thường.

const PI = Math.PI
const VN_TZ_OFFSET_HOURS = 7
const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh'

function INT(d) {
  return Math.floor(d)
}

/**
 * Chuyển ngày Dương lịch (dd/mm/yyyy) sang số ngày Julius (Julian Day Number).
 */
export function jdFromDate(dd, mm, yy) {
  const a = INT((14 - mm) / 12)
  const y = yy + 4800 - a
  const m = mm + 12 * a - 3
  let jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - INT(y / 100) + INT(y / 400) - 32045
  if (jd < 2299161) {
    jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - 32083
  }
  return jd
}

function getNewMoonDay(k, timeZone) {
  const T = k / 1236.85
  const T2 = T * T
  const T3 = T2 * T
  const dr = PI / 180
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr)
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M)
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr)
  C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr)
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr))
  C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M))
  C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr))
  C1 = C1 + 0.001 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M))
  let deltat
  if (T < -11) {
    deltat = 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
  } else {
    deltat = -0.000278 + 0.000265 * T + 0.000262 * T2
  }
  const JdNew = Jd1 + C1 - deltat
  return INT(JdNew + 0.5 + timeZone / 24)
}

function getSunLongitude(jdn, timeZone) {
  const T = (jdn - 2451545.5 - timeZone / 24) / 36525
  const T2 = T * T
  const dr = PI / 180
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2
  let DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M)
  DL = DL + (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M)
  let L = L0 + DL
  L = L * dr
  L = L - PI * 2 * INT(L / (PI * 2))
  return INT((L / PI) * 6)
}

function getLunarMonth11(yy, timeZone) {
  const off = jdFromDate(31, 12, yy) - 2415021
  const k = INT(off / 29.530588853)
  let nm = getNewMoonDay(k, timeZone)
  const sunLong = getSunLongitude(nm, timeZone)
  if (sunLong >= 9) {
    nm = getNewMoonDay(k - 1, timeZone)
  }
  return nm
}

function getLeapMonthOffset(a11, timeZone) {
  const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5)
  let last = 0
  let i = 1
  let arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone)
  do {
    last = arc
    i++
    arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone)
  } while (arc !== last && i < 14)
  return i - 1
}

/**
 * Đổi ngày Dương lịch sang Âm lịch Việt Nam (mặc định UTC+7).
 * @param {number} dd Ngày dương lịch (1-31)
 * @param {number} mm Tháng dương lịch (1-12)
 * @param {number} yy Năm dương lịch (vd: 2026)
 * @param {number} [timeZone=7]
 * @returns {{ day: number, month: number, year: number, leap: boolean }}
 */
export function convertSolarToLunar(dd, mm, yy, timeZone = VN_TZ_OFFSET_HOURS) {
  const dayNumber = jdFromDate(dd, mm, yy)
  const k = INT((dayNumber - 2415021.076998695) / 29.530588853)
  let monthStart = getNewMoonDay(k + 1, timeZone)
  if (monthStart > dayNumber) {
    monthStart = getNewMoonDay(k, timeZone)
  }
  let a11 = getLunarMonth11(yy, timeZone)
  let b11 = a11
  let lunarYear
  if (a11 >= monthStart) {
    lunarYear = yy
    a11 = getLunarMonth11(yy - 1, timeZone)
  } else {
    lunarYear = yy + 1
    b11 = getLunarMonth11(yy + 1, timeZone)
  }
  const lunarDay = dayNumber - monthStart + 1
  const diff = INT((monthStart - a11) / 29)
  let lunarLeap = false
  let lunarMonth = diff + 11
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11, timeZone)
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10
      if (diff === leapMonthDiff) {
        lunarLeap = true
      }
    }
  }
  if (lunarMonth > 12) {
    lunarMonth = lunarMonth - 12
  }
  if (lunarMonth >= 11 && diff < 4) {
    lunarYear -= 1
  }
  return { day: lunarDay, month: lunarMonth, year: lunarYear, leap: lunarLeap }
}

/**
 * Lấy ngày/tháng/năm hiện tại theo múi giờ Việt Nam (Asia/Ho_Chi_Minh).
 * @param {Date} [date=new Date()]
 * @returns {{ day: number, month: number, year: number }}
 */
export function getVietnamDateParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const parts = formatter.formatToParts(date)
  const get = (type) => Number(parts.find((p) => p.type === type)?.value || 0)
  return {
    day: get('day'),
    month: get('month'),
    year: get('year'),
  }
}

export const BRAND_SLOGAN = 'Lưu Kỷ Niệm — Trọn vẹn từng khoảnh khắc'

const TET_IMAGES = ['./pic/tet-nguyen-dan.jpg', './pic/tet-nguyen-dan1.jpg']

export const HOLIDAY_DEFINITIONS = [
  {
    id: 'tet-nguyen-dan',
    calendar: 'lunar',
    title: 'Tết Nguyên\u00A0Đán',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Chúc\u00A0mừng năm\u00A0mới - An\u00A0khang thịnh\u00A0vượng.',
    images: TET_IMAGES,
    match: (_s, l) => !l.leap && ((l.month === 12 && l.day >= 25) || (l.month === 1 && l.day <= 6)),
  },
  {
    id: 'tet-duong-lich',
    calendar: 'solar',
    title: 'Tết Dương\u00A0Lịch',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Năm\u00A0mới khởi\u00A0đầu\u00A0mới, vạn\u00A0điều như\u00A0ý.',
    image: './pic/tet-duong-lich.jpg',
    match: (s) => (s.month === 12 && s.day >= 30) || (s.month === 1 && s.day <= 3),
  },
  {
    id: 'valentine',
    calendar: 'solar',
    title: 'Lễ Tình\u00A0Nhân',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Lưu\u00A0giữ từng giây\u00A0phút ngọt\u00A0ngào bên nửa\u00A0kia.',
    image: './pic/valentine.jpg',
    match: (s) => s.month === 2 && s.day >= 12 && s.day <= 15,
  },
  {
    id: 'quoc-te-phu-nu',
    calendar: 'solar',
    title: 'Quốc\u00A0Tế Phụ\u00A0Nữ',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Chúc một\u00A0nửa thế\u00A0giới luôn rạng\u00A0rỡ, hạnh\u00A0phúc.',
    image: './pic/quoc-te-phu-nu.jpg',
    match: (s) => s.month === 3 && s.day >= 6 && s.day <= 9,
  },
  {
    id: 'quoc-te-hanh-phuc',
    calendar: 'solar',
    title: 'Quốc\u00A0Tế Hạnh\u00A0Phúc',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Hạnh\u00A0phúc là lưu\u00A0giữ tiếng\u00A0cười bên người\u00A0thương.',
    image: './pic/quoc-te-hanh-phuc.jpg',
    match: (s) => s.month === 3 && s.day >= 19 && s.day <= 21,
  },
  {
    id: 'giai-phong-30-4',
    calendar: 'solar',
    title: 'Ngày Giải\u00A0Phóng Miền\u00A0Nam',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Tự\u00A0hào lịch\u00A0sử, trân\u00A0quý từng ngày bình\u00A0yên.',
    image: './pic/giai-phong-30-4.jpg',
    match: (s) => s.month === 4 && s.day >= 28 && s.day <= 30,
  },
  {
    id: 'quoc-te-lao-dong',
    calendar: 'solar',
    title: 'Quốc\u00A0Tế Lao\u00A0Động',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Chúc kỳ\u00A0nghỉ lễ thư\u00A0giãn và thật nhiều niềm\u00A0vui.',
    image: './pic/quoc-te-lao-dong.jpg',
    match: (s) => s.month === 5 && s.day >= 1 && s.day <= 2,
  },
  {
    id: 'sinh-nhat-bac',
    calendar: 'solar',
    title: 'Ngày\u00A0Sinh Chủ\u00A0Tịch Hồ\u00A0Chí\u00A0Minh',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Đời\u00A0đời nhớ\u00A0ơn vị Cha\u00A0già kính\u00A0yêu của dân\u00A0tộc.',
    image: './pic/sinh-nhat-bac.jpg',
    match: (s) => s.month === 5 && s.day >= 18 && s.day <= 20,
  },
  {
    id: 'quoc-te-thieu-nhi',
    calendar: 'solar',
    title: 'Quốc\u00A0Tế Thiếu\u00A0Nhi',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Lưu\u00A0giữ những nụ\u00A0cười hồn\u00A0nhiên nhất của tuổi\u00A0thơ.',
    image: './pic/quoc-te-thieu-nhi.jpg',
    match: (s) => (s.month === 5 && s.day === 31) || (s.month === 6 && s.day <= 2),
  },
  {
    id: 'gia-dinh-vn',
    calendar: 'solar',
    title: 'Ngày Gia\u00A0Đình Việt\u00A0Nam',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Gia\u00A0đình là tổ\u00A0ấm bình\u00A0yên nhất để trở\u00A0về.',
    image: './pic/gia-dinh-vn.jpg',
    match: (s) => s.month === 6 && s.day >= 26 && s.day <= 29,
  },
  {
    id: 'thuong-binh-liet-si',
    calendar: 'solar',
    title: 'Ngày Thương\u00A0Binh - Liệt\u00A0Sĩ',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Thành\u00A0kính tri\u00A0ân các anh\u00A0hùng liệt\u00A0sĩ.',
    image: './pic/thuong-binh-liet-si.jpg',
    match: (s) => s.month === 7 && s.day >= 26 && s.day <= 28,
  },
  {
    id: 'le-vu-lan',
    calendar: 'lunar',
    title: 'Lễ Vu\u00A0Lan Báo\u00A0Hiếu',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Biết\u00A0ơn và trân\u00A0trọng từng phút\u00A0giây bên cha\u00A0mẹ.',
    image: './pic/le-vu-lan.jpg',
    match: (_s, l) => !l.leap && l.month === 7 && l.day >= 12 && l.day <= 16,
  },
  {
    id: 'quoc-khanh-2-9',
    calendar: 'solar',
    title: 'Quốc\u00A0Khánh Việt\u00A0Nam',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Tự\u00A0hào Việt\u00A0Nam, mừng ngày Tết\u00A0Độc\u00A0Lập.',
    image: './pic/quoc-khanh-2-9.jpg',
    match: (s) => (s.month === 8 && s.day >= 30) || (s.month === 9 && s.day <= 4),
  },
  {
    id: 'trung-thu',
    calendar: 'lunar',
    title: 'Tết Trung\u00A0Thu',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Đêm\u00A0trăng đoàn\u00A0viên, ấm\u00A0áp tình\u00A0thân sum\u00A0vầy.',
    image: './pic/trung-thu.jpg',
    match: (_s, l) => !l.leap && l.month === 8 && l.day >= 12 && l.day <= 16,
  },
  {
    id: 'phu-nu-vn-20-10',
    calendar: 'solar',
    title: 'Ngày Phụ\u00A0Nữ Việt\u00A0Nam',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Tôn\u00A0vinh vẻ\u00A0đẹp dịu\u00A0dàng và yêu\u00A0thương của phụ\u00A0nữ\u00A0Việt.',
    image: './pic/phu-nu-vn-20-10.jpg',
    match: (s) => s.month === 10 && s.day >= 18 && s.day <= 21,
  },
  {
    id: 'nha-giao-20-11',
    calendar: 'solar',
    title: 'Ngày Nhà\u00A0Giáo Việt\u00A0Nam',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Trân\u00A0trọng biết\u00A0ơn công\u00A0lao dạy\u00A0dỗ của quý thầy\u00A0cô.',
    image: './pic/nha-giao-20-11.jpg',
    match: (s) => s.month === 11 && s.day >= 18 && s.day <= 21,
  },
  {
    id: 'ngay-van-hoa-vn',
    calendar: 'solar',
    title: 'Ngày Văn\u00A0Hóa Việt\u00A0Nam',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Gìn\u00A0giữ và lan\u00A0tỏa nét\u00A0đẹp văn\u00A0hóa Việt\u00A0Nam.',
    image: './pic/ngay-van-hoa-vn.jpg',
    match: (s) => s.month === 11 && s.day >= 23 && s.day <= 25,
  },
  {
    id: 'giang-sinh',
    calendar: 'solar',
    title: 'Lễ Giáng\u00A0Sinh',
    badge: 'LUUKYNIEM.COM',
    greeting: 'Chúc Giáng\u00A0Sinh an\u00A0lành, ấm\u00A0áp bên người\u00A0thân.',
    image: './pic/giang-sinh.jpg',
    match: (s) => s.month === 12 && s.day >= 22 && s.day <= 26,
  },
]

export const DEFAULT_SPLASH = {
  id: 'default',
  calendar: 'solar',
  title: 'Lưu\u00A0Kỷ\u00A0Niệm',
  badge: 'LUUKYNIEM.COM',
  greeting: 'Lưu\u00A0giữ khoảnh\u00A0khắc đáng\u00A0nhớ bên người\u00A0thương.',
  image: './pic/default.jpg',
  slogan: BRAND_SLOGAN,
}

/**
 * Xác định nội dung màn hình chờ theo ngày Dương lịch Việt Nam.
 * @param {Date | { day: number, month: number, year: number }} [input]
 * @param {{ randomValue?: number }} [options]
 */
export function resolveHolidaySplash(input = new Date(), options = {}) {
  const solar =
    input instanceof Date
      ? getVietnamDateParts(input)
      : { day: Number(input.day), month: Number(input.month), year: Number(input.year) }
  const lunar = convertSolarToLunar(solar.day, solar.month, solar.year, VN_TZ_OFFSET_HOURS)

  const matched = HOLIDAY_DEFINITIONS.find((def) => def.match(solar, lunar))
  if (!matched) {
    return {
      ...DEFAULT_SPLASH,
      solar,
      lunar,
      slogan: BRAND_SLOGAN,
    }
  }

  let image = matched.image
  if (Array.isArray(matched.images) && matched.images.length) {
    const r = typeof options.randomValue === 'number' ? options.randomValue : Math.random()
    const idx = Math.min(matched.images.length - 1, Math.max(0, Math.floor(r * matched.images.length)))
    image = matched.images[idx]
  }

  return {
    id: matched.id,
    calendar: matched.calendar,
    title: matched.title,
    badge: matched.badge,
    greeting: matched.greeting,
    image,
    solar,
    lunar,
    slogan: BRAND_SLOGAN,
  }
}
