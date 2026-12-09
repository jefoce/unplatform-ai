import 'server-only'

import path from 'node:path'

import { STORAGE_ROOT } from '../paths'

/**
 * True for an http(s) URL kept as-is in a tool output.
 */
export function isRemoteToolOutput(file: string): boolean {
  return file.startsWith('http://') || file.startsWith('https://')
}

/**
 * Stores a local tool output relative to the storage root.
 * Remote URLs pass through. A path outside the root throws.
 */
export function toolOutputRef(file: string): string {
  if (isRemoteToolOutput(file)) {
    return file
  }

  return path.relative(STORAGE_ROOT, absoluteWithinRoot(file))
}

/**
 * Resolves a stored tool output to an absolute path.
 * Accepts new root-relative refs and legacy absolute paths under the root.
 * A remote URL passes through. Anything outside the root throws.
 */
export function resolveToolOutputFile(file: string): string {
  if (isRemoteToolOutput(file)) {
    return file
  }

  return absoluteWithinRoot(file)
}

function absoluteWithinRoot(file: string): string {
  const resolved = path.resolve(STORAGE_ROOT, file)
  const relative = path.relative(STORAGE_ROOT, resolved)

  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error(`Tool output path is outside the storage root: ${file}`)
  }

  return resolved
}
