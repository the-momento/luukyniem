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

export const BRAND_SLOGAN = 'Lưu Kỷ Niệm — Lưu giữ trọn vẹn từng khoảnh khắc đáng nhớ'

const TET_IMAGES = ['./pic/tet-nguyen-dan.jpg', './pic/tet-nguyen-dan1.jpg']

export const HOLIDAY_DEFINITIONS = [
  {
    id: 'tet-nguyen-dan',
    calendar: 'lunar',
    title: 'Chúc Mừng Năm Mới — Tết Nguyên Đán',
    badge: 'Tết Cổ Truyền Việt Nam',
    greeting: 'Kính chúc bạn và gia đình một năm mới an khang thịnh vượng, vạn sự như ý và ngập tràn khoảnh khắc đoàn viên.',
    images: TET_IMAGES,
    match: (_s, l) => !l.leap && ((l.month === 12 && l.day >= 25) || (l.month === 1 && l.day <= 6)),
  },
  {
    id: 'tet-duong-lich',
    calendar: 'solar',
    title: 'Chúc Mừng Năm Mới',
    badge: 'Tết Dương Lịch · 01/01',
    greeting: 'Khép lại năm cũ trọn vẹn và cùng mở ra hành trình mới với thật nhiều ký ức rạng rỡ bên người thương.',
    image: './pic/tet-duong-lich.jpg',
    match: (s) => (s.month === 12 && s.day >= 30) || (s.month === 1 && s.day <= 3),
  },
  {
    id: 'valentine',
    calendar: 'solar',
    title: 'Lễ Tình Nhân Ngọt Ngào',
    badge: 'Valentine · 14/02',
    greeting: 'Gửi trọn yêu thương đến nửa kia và lưu lại từng giây phút ngọt ngào của riêng hai bạn.',
    image: './pic/valentine.jpg',
    match: (s) => s.month === 2 && s.day >= 12 && s.day <= 15,
  },
  {
    id: 'quoc-te-phu-nu',
    calendar: 'solar',
    title: 'Chúc Mừng Ngày Quốc Tế Phụ Nữ',
    badge: '08/03 · International Women’s Day',
    greeting: 'Trân trọng và tôn vinh vẻ đẹp, sự dịu dàng cùng những đóng góp tuyệt vời của một nửa thế giới.',
    image: './pic/quoc-te-phu-nu.jpg',
    match: (s) => s.month === 3 && s.day >= 6 && s.day <= 9,
  },
  {
    id: 'quoc-te-hanh-phuc',
    calendar: 'solar',
    title: 'Ngày Quốc Tế Hạnh Phúc',
    badge: '20/03 · Happiness Day',
    greeting: 'Hạnh phúc đôi khi chỉ là một bức ảnh cũ gợi lại tiếng cười của những người bạn yêu thương nhất.',
    image: './pic/quoc-te-hanh-phuc.jpg',
    match: (s) => s.month === 3 && s.day >= 19 && s.day <= 21,
  },
  {
    id: 'giai-phong-30-4',
    calendar: 'solar',
    title: 'Ngày Giải Phóng Miền Nam',
    badge: '30/04 · Thống Nhất Đất Nước',
    greeting: 'Tự hào ghi nhớ dấu mốc lịch sử hào hùng và trân quý từng ngày bình yên của đất nước.',
    image: './pic/giai-phong-30-4.jpg',
    match: (s) => s.month === 4 && s.day >= 28 && s.day <= 30,
  },
  {
    id: 'quoc-te-lao-dong',
    calendar: 'solar',
    title: 'Ngày Quốc Tế Lao Động',
    badge: '01/05 · Ngày Nghỉ Trọn Vẹn',
    greeting: 'Chúc bạn một kỳ nghỉ lễ thư giãn, tái tạo năng lượng và lưu giữ thật nhiều chuyến đi đáng nhớ.',
    image: './pic/quoc-te-lao-dong.jpg',
    match: (s) => s.month === 5 && s.day >= 1 && s.day <= 2,
  },
  {
    id: 'sinh-nhat-bac',
    calendar: 'solar',
    title: 'Kỷ Niệm Ngày Sinh Chủ Tịch Hồ Chí Minh',
    badge: '19/05 · Đời Đời Nhớ Ơn Bác',
    greeting: 'Thành kính tưởng nhớ công lao to lớn của Người và gìn giữ những giá trị đẹp đẽ cho thế hệ mai sau.',
    image: './pic/sinh-nhat-bac.jpg',
    match: (s) => s.month === 5 && s.day >= 18 && s.day <= 20,
  },
  {
    id: 'quoc-te-thieu-nhi',
    calendar: 'solar',
    title: 'Chúc Mừng Quốc Tế Thiếu Nhi',
    badge: '01/06 · Tuổi Thơ Rực Rỡ',
    greeting: 'Chúc các em nhỏ luôn hồn nhiên, vui khỏe và có thật nhiều bức ảnh tuổi thơ trong trẻo.',
    image: './pic/quoc-te-thieu-nhi.jpg',
    match: (s) => (s.month === 5 && s.day === 31) || (s.month === 6 && s.day <= 2),
  },
  {
    id: 'gia-dinh-vn',
    calendar: 'solar',
    title: 'Ngày Gia Đình Việt Nam',
    badge: '28/06 · Yêu Thương Đong Đầy',
    greeting: 'Gia đình luôn là bến đỗ bình yên nhất — nơi cất giữ những khoảnh khắc không gì thay thế được.',
    image: './pic/gia-dinh-vn.jpg',
    match: (s) => s.month === 6 && s.day >= 26 && s.day <= 29,
  },
  {
    id: 'thuong-binh-liet-si',
    calendar: 'solar',
    title: 'Ngày Thương Binh — Liệt Sĩ',
    badge: '27/07 · Uống Nước Nhớ Nguồn',
    greeting: 'Thành kính tri ân các anh hùng liệt sĩ và những người có công với đất nước.',
    image: './pic/thuong-binh-liet-si.jpg',
    match: (s) => s.month === 7 && s.day >= 26 && s.day <= 28,
  },
  {
    id: 'le-vu-lan',
    calendar: 'lunar',
    title: 'Mùa Lễ Vu Lan Báo Hiếu',
    badge: 'Rằm Tháng Bảy Âm Lịch',
    greeting: 'Gửi lòng biết ơn sâu sắc đến đấng sinh thành và trân trọng từng phút giây được ở bên cha mẹ.',
    image: './pic/le-vu-lan.jpg',
    match: (_s, l) => !l.leap && l.month === 7 && l.day >= 12 && l.day <= 16,
  },
  {
    id: 'quoc-khanh-2-9',
    calendar: 'solar',
    title: 'Chúc Mừng Quốc Khánh Việt Nam',
    badge: '02/09 · Tự Hào Việt Nam',
    greeting: 'Mừng Tết Độc Lập — chúc bạn kỳ nghỉ lễ ấm áp, tự hào và ngập tràn khoảnh khắc đáng nhớ.',
    image: './pic/quoc-khanh-2-9.jpg',
    match: (s) => (s.month === 8 && s.day >= 30) || (s.month === 9 && s.day <= 4),
  },
  {
    id: 'trung-thu',
    calendar: 'lunar',
    title: 'Vui Hội Tết Trung Thu',
    badge: 'Rằm Tháng Tám Âm Lịch',
    greeting: 'Dưới ánh trăng rằm tròn đầy, chúc bạn và người thân một mùa Trung Thu sum vầy và ấm áp.',
    image: './pic/trung-thu.jpg',
    match: (_s, l) => !l.leap && l.month === 8 && l.day >= 12 && l.day <= 16,
  },
  {
    id: 'phu-nu-vn-20-10',
    calendar: 'solar',
    title: 'Chúc Mừng Ngày Phụ Nữ Việt Nam',
    badge: '20/10 · Rạng Rỡ Yêu Thương',
    greeting: 'Chúc các bà, các mẹ và những người phụ nữ Việt Nam luôn xinh đẹp, bình an và ngập tràn hạnh phúc.',
    image: './pic/phu-nu-vn-20-10.jpg',
    match: (s) => s.month === 10 && s.day >= 18 && s.day <= 21,
  },
  {
    id: 'nha-giao-20-11',
    calendar: 'solar',
    title: 'Chúc Mừng Ngày Nhà Giáo Việt Nam',
    badge: '20/11 · Tôn Sư Trọng Đạo',
    greeting: 'Tri ân những người lái đò thầm lặng đã chắp cánh tri thức và lưu giữ ký ức đẹp của bao thế hệ học trò.',
    image: './pic/nha-giao-20-11.jpg',
    match: (s) => s.month === 11 && s.day >= 18 && s.day <= 21,
  },
  {
    id: 'ngay-van-hoa-vn',
    calendar: 'solar',
    title: 'Ngày Văn Hóa Việt Nam',
    badge: '24/11 · Gìn Giữ Bản Sắc',
    greeting: 'Tự hào gìn giữ và lan tỏa những nét đẹp văn hóa, truyền thống quý báu của dân tộc Việt Nam.',
    image: './pic/ngay-van-hoa-vn.jpg',
    match: (s) => s.month === 11 && s.day >= 23 && s.day <= 25,
  },
  {
    id: 'giang-sinh',
    calendar: 'solar',
    title: 'Giáng Sinh An Lành',
    badge: 'Merry Christmas · 25/12',
    greeting: 'Chúc bạn một mùa Giáng Sinh ấm áp, bình an và tràn đầy yêu thương bên gia đình và bạn bè.',
    image: './pic/giang-sinh.jpg',
    match: (s) => s.month === 12 && s.day >= 22 && s.day <= 26,
  },
]

export const DEFAULT_SPLASH = {
  id: 'default',
  calendar: 'solar',
  title: 'Chào mừng đến với Lưu Kỷ Niệm',
  badge: 'LuuKyNiem.com',
  greeting: 'Mỗi bức ảnh là một câu chuyện — cùng lưu giữ lại những giây phút đẹp nhất của riêng bạn và người thương.',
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
