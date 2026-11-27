// @ts-check

/**
 * CPU only. The model has no accelerated provider it trusts yet.
 * @returns {string[]}
 */
export function cpuOnly() {
  return []
}

/**
 * DirectML on Windows, CPU elsewhere.
 * @returns {string[]}
 */
export function dmlOrCpu() {
  if (process.platform === 'win32') {
    return ['dml']
  }

  return []
}

/**
 * CoreML on macOS, DirectML on Windows, CPU elsewhere.
 * @returns {string[]}
 */
export function coremlOrDml() {
  if (process.platform === 'darwin') {
    return ['coreml']
  }

  if (process.platform === 'win32') {
    return ['dml']
  }

  return []
}
