import path from 'node:path'

/**
 * Turns a case file path into forward-slash form for stable keys and order.
 */
export function normalizeCasePath(file) {
  return file.replaceAll('\\', '/')
}

/**
 * True only for the keychain-real case file on every path separator.
 */
export function isKeychainRealFile(file) {
  return path.basename(normalizeCasePath(file)) === 'keychain-real.mjs'
}
