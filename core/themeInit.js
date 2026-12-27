// Khởi tạo chế độ giao diện Tối / Sáng / Theo trình duyệt ngay khi tải trang (tránh nháy màu & tuân thủ CSP).
;(function () {
  var root = document.documentElement
  root.dataset.theme = 'poster'
  var pref = 'dark'
  try {
    var saved = localStorage.getItem('lkn_color_scheme')
    if (saved === 'dark' || saved === 'light' || saved === 'system') pref = saved
  } catch (e) {
    // ignore storage access issues
  }
  var resolved = pref
  if (pref === 'system') {
    resolved =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  }
  root.dataset.colorSchemePref = pref
  root.dataset.colorScheme = resolved
})()
