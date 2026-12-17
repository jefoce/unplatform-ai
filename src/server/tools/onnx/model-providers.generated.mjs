// @ts-check

/**
 * Engine runtime copy of the built-in model providers. Generated from
 * BUILTIN_MODELS.providers, matched by `tests/model-providers.test.ts`.
 * @type {Record<string, Partial<Record<string, { provider: string, deviceId?: number, mlProgram?: boolean, videoProvider?: string }>>>}
 */
export const MODEL_PROVIDERS = {
  'birefnet-lite': { darwin: { provider: 'cpu' }, win32: { provider: 'dml' } },
  'ddcolor-tiny': { darwin: { provider: 'cpu' } },
  'gfpgan-1-4': { darwin: { provider: 'coreml', mlProgram: true } },
  'isnet-general-use': {
    darwin: { provider: 'cpu', videoProvider: 'coreml' },
    win32: { provider: 'dml' },
  },
  'realesr-anime6b': { win32: { provider: 'dml' } },
  'realesr-x4v3': { darwin: { provider: 'coreml' }, win32: { provider: 'dml' } },
  'rife-4': { darwin: { provider: 'cpu' } },
  'sam2-base': { darwin: { provider: 'cpu' }, win32: { provider: 'dml' } },
  'sam2-tiny': { darwin: { provider: 'cpu' }, win32: { provider: 'dml' } },
  u2net: {
    darwin: { provider: 'cpu', videoProvider: 'coreml' },
    win32: { provider: 'dml' },
  },
  'upscale-quality': {
    darwin: { provider: 'coreml', mlProgram: true },
    win32: { provider: 'dml' },
  },
  yunet: { darwin: { provider: 'cpu' } },
}

/**
 * Engine thread counts from BUILTIN_MODELS.intraOpNumThreads.
 * A model without an entry uses half the logical CPUs.
 * @type {Record<string, number>}
 */
export const MODEL_THREADS = {}
