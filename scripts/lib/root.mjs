// @ts-check
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Repository root from a module URL under scripts/lib.
 * A win32 URL converts to a drive path on any host.
 * @param {URL | string} [moduleUrl]
 * @param {NodeJS.Platform} [platform]
 * @returns {string}
 */
export function projectRoot(moduleUrl = import.meta.url, platform = process.platform) {
  const url = new URL('../..', moduleUrl)
  const file = fileURLToPath(url, { windows: platform === 'win32' })

  if (platform === 'win32') {
    return path.win32.resolve(file.replace(/^\/(?=[A-Za-z]:)/, ''))
  }

  return path.posix.resolve(file)
}

export const ROOT = projectRoot()
