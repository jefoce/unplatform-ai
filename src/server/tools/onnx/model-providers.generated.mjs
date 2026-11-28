// @ts-check

/**
 * Engine runtime copy of the built-in model providers. Generated from
 * BUILTIN_MODELS.providers, matched by `tests/model-providers.test.ts`.
 * @type {Record<string, Partial<Record<string, { provider: string, deviceId?: number }>>>}
 */
export const MODEL_PROVIDERS = {
  'birefnet-lite': { darwin: { provider: 'cpu' }, win32: { provider: 'dml' } },
  'isnet-general-use': { darwin: { provider: 'cpu' }, win32: { provider: 'dml' } },
  u2net: { darwin: { provider: 'cpu' }, win32: { provider: 'dml' } },
  'realesr-anime6b': { win32: { provider: 'dml' } },
  'realesr-x4v3': { win32: { provider: 'dml' } },
  'upscale-quality': { win32: { provider: 'dml' } },
  'sam2-base': { win32: { provider: 'dml' } },
  'sam2-tiny': { win32: { provider: 'dml' } },
}

/**
 * Engine thread counts from BUILTIN_MODELS.intraOpNumThreads.
 * A model without an entry uses half the logical CPUs.
 * @type {Record<string, number>}
 */
export const MODEL_THREADS = {}
