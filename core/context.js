// Ngữ cảnh (App Context) dùng chung để các module giao tiếp qua Dependency Injection & EventTarget,
// tuyệt đối không dùng biến toàn cục window.*.

export function createAppContext({ storage = null, config = {} } = {}) {
  const features = new Map()
  const services = new Map()
  const bus = new EventTarget()
  const state = {
    currentUser: null,
    activeMemberId: null,
    loadedFeatures: [],
    failedFeatures: [],
  }

  function registerFeature(name, api) {
    if (!name) return
    features.set(name, api || {})
  }

  function getFeature(name) {
    return features.get(name) || null
  }

  function hasFeature(name) {
    return features.has(name)
  }

  function registerService(name, impl) {
    if (!name) return
    services.set(name, impl)
  }

  function getService(name) {
    return services.get(name) || null
  }

  function emit(eventName, detail) {
    bus.dispatchEvent(new CustomEvent(eventName, { detail }))
  }

  function on(eventName, handler, options) {
    bus.addEventListener(eventName, handler, options)
    return () => bus.removeEventListener(eventName, handler, options)
  }

  function callFeature(featureName, methodName, fallback, ...args) {
    const mod = features.get(featureName)
    const fn = mod && typeof mod[methodName] === 'function' ? mod[methodName] : null
    if (!fn) return typeof fallback === 'function' ? fallback(...args) : fallback
    return fn(...args)
  }

  return {
    storage,
    config,
    state,
    features,
    registerFeature,
    getFeature,
    hasFeature,
    registerService,
    getService,
    callFeature,
    emit,
    on,
  }
}
