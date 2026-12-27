// Cấu hình tầng lưu trữ media qua Cloudflare R2 Worker (xác thực bằng Firebase ID Token).
// LƯU Ý BẢO MẬT: Tuyệt đối không đặt API Secret hay mật khẩu cứng phía trình duyệt.

export const STORAGE_CONFIG = {
  // Nhà cung cấp mặc định khi tải tệp mới: 'r2' | 'local'
  defaultMediaProvider: 'r2',

  r2: {
    publicBaseUrl: 'https://media.luukyniem.com',
    uploadEndpoint: 'https://luukyniem-r2.the-momento.workers.dev',
    deleteEndpoint: 'https://luukyniem-r2.the-momento.workers.dev',
    // Chế độ mặc định cho tệp mới: 'public' | 'encrypted'
    defaultVisibility: 'public',
  },
}

export function isR2Configured(cfg = STORAGE_CONFIG.r2) {
  return Boolean(cfg && cfg.publicBaseUrl?.trim() && cfg.uploadEndpoint?.trim())
}

export function resolveActiveMediaProvider(cfg = STORAGE_CONFIG) {
  if (cfg.defaultMediaProvider === 'r2' && isR2Configured(cfg.r2)) return 'r2'
  if (isR2Configured(cfg.r2) && cfg.defaultMediaProvider !== 'local') return 'r2'
  return 'local'
}
