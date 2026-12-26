// Cấu hình tách riêng tầng lưu trữ media (Cloudinary giai đoạn đầu, sẵn sàng nâng cấp Cloudflare R2).
// LƯU Ý BẢO MẬT: Không bao giờ đặt API Secret phía trình duyệt.
// Chỉ dùng cloudName và uploadPreset loại Unsigned cho Cloudinary.

export const STORAGE_CONFIG = {
  // Nhà cung cấp mặc định khi tải tệp mới: 'local' | 'cloudinary' | 'r2'
  // Tự động chuyển sang 'cloudinary' khi đã điền cloudName + uploadPreset bên dưới.
  defaultMediaProvider: 'local',

  cloudinary: {
    cloudName: '',
    uploadPreset: '',
    folder: 'so-ky-niem',
    // Chế độ mặc định cho tệp mới: 'public' | 'encrypted'
    defaultVisibility: 'public',
  },

  r2: {
    // Điền URL worker/public bucket khi nâng cấp lên Cloudflare R2.
    publicBaseUrl: '',
    uploadEndpoint: '',
  },
}

export function isCloudinaryConfigured(cfg = STORAGE_CONFIG.cloudinary) {
  return Boolean(cfg && cfg.cloudName.trim() && cfg.uploadPreset.trim())
}

export function isR2Configured(cfg = STORAGE_CONFIG.r2) {
  return Boolean(cfg && cfg.publicBaseUrl.trim() && cfg.uploadEndpoint.trim())
}

export function resolveActiveMediaProvider(cfg = STORAGE_CONFIG) {
  if (cfg.defaultMediaProvider === 'r2' && isR2Configured(cfg.r2)) return 'r2'
  if (cfg.defaultMediaProvider === 'cloudinary' && isCloudinaryConfigured(cfg.cloudinary)) {
    return 'cloudinary'
  }
  if (isCloudinaryConfigured(cfg.cloudinary)) return 'cloudinary'
  return 'local'
}
