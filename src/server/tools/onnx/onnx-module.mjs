// @ts-check
/**
 * Module specifier for onnxruntime in the engine child.
 * The server sets UNPLATFORM_ORT_MODULE to the CUDA runtime overlay entry.
 * @param {Partial<NodeJS.ProcessEnv>} [env]
 * @returns {string}
 */
export function onnxModuleSpecifier(env) {
  if (env === undefined) {
    return readOverride(process.env.UNPLATFORM_ORT_MODULE)
  }

  return readOverride(env.UNPLATFORM_ORT_MODULE)
}

/**
 * @param {string | undefined} value
 * @returns {string}
 */
function readOverride(value) {
  if (typeof value !== 'string') {
    return 'onnxruntime-node'
  }

  const trimmed = value.trim()

  if (trimmed === '') {
    return 'onnxruntime-node'
  }

  return trimmed
}
