// Cấu hình khởi tạo Firebase Modular SDK (zero-build CDN ESM, tương thích GitHub Pages).
// Toàn bộ đường dẫn nội bộ đều dùng ./ để không bị lỗi khi deploy lên subpath.

const FIREBASE_SDK_VERSION = '11.4.0'

let cachedPromise = null
let cachedInstance = null

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
})

export function handleFirestoreError(auth, error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid ?? null,
      email: auth?.currentUser?.email ?? null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId ?? null,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo))
  throw new Error(JSON.stringify(errInfo))
}

async function loadConfig() {
  const res = await fetch('./firebase-applet-config.json', { cache: 'no-cache' })
  if (!res.ok) {
    throw new Error('Không tìm thấy tệp cấu hình ./firebase-applet-config.json')
  }
  const cfg = await res.json()
  if (!cfg || !cfg.projectId || !cfg.apiKey) {
    throw new Error('Cấu hình Firebase chưa đầy đủ.')
  }
  return cfg
}

export async function getFirebaseClient() {
  if (cachedInstance) return cachedInstance
  if (cachedPromise) return cachedPromise

  cachedPromise = (async () => {
    try {
      const cfg = await loadConfig()
      const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`
      const [appMod, authMod, fsMod] = await Promise.all([
        import(`${base}/firebase-app.js`),
        import(`${base}/firebase-auth.js`),
        import(`${base}/firebase-firestore.js`),
      ])

      const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(cfg)
      const auth = authMod.getAuth(app)
      const dbId =
        typeof cfg.firestoreDatabaseId === 'string' &&
        cfg.firestoreDatabaseId.trim() &&
        cfg.firestoreDatabaseId.trim() !== '(default)'
          ? cfg.firestoreDatabaseId.trim()
          : undefined
      let db
      if (typeof fsMod.initializeFirestore === 'function') {
        try {
          db = dbId
            ? fsMod.initializeFirestore(app, { ignoreUndefinedProperties: true }, dbId)
            : fsMod.initializeFirestore(app, { ignoreUndefinedProperties: true })
        } catch {
          db = dbId ? fsMod.getFirestore(app, dbId) : fsMod.getFirestore(app)
        }
      } else {
        db = dbId ? fsMod.getFirestore(app, dbId) : fsMod.getFirestore(app)
      }
      const googleProvider = new authMod.GoogleAuthProvider()
      googleProvider.setCustomParameters({ prompt: 'select_account' })

      // Startup connection validation (non-blocking so slow checks never stall F5/Admin boot)
      fsMod.getDocFromServer(fsMod.doc(db, 'test', 'connection')).catch((err) => {
        if (err instanceof Error && err.message.includes('the client is offline')) {
          console.error('Vui lòng kiểm tra kết nối mạng hoặc cấu hình Firebase.')
        }
      })

      cachedInstance = {
        cfg,
        app,
        auth,
        db,
        googleProvider,
        authMod,
        fsMod,
      }
      return cachedInstance
    } catch (err) {
      cachedPromise = null
      throw err
    }
  })()

  return cachedPromise
}
