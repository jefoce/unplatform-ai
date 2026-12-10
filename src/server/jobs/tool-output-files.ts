import 'server-only'

import path from 'node:path'

import { STORAGE_ROOT, toPosixRef } from '../paths'

interface RefPath {
  readonly sep: string
  isAbsolute(value: string): boolean
  join(...parts: string[]): string
  relative(from: string, to: string): string
  resolve(...parts: string[]): string
}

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
export function toolOutputRef(file: string, pathApi: RefPath = path): string {
  if (isRemoteToolOutput(file)) {
    return file
  }

  return toPosixRef(pathApi.relative(STORAGE_ROOT, absoluteWithinRoot(file, pathApi)))
}

/**
 * Resolves a stored tool output to an absolute path.
 * Accepts new root-relative refs and legacy absolute paths under the root.
 * A remote URL passes through. Anything outside the root throws.
 */
export function resolveToolOutputFile(file: string, pathApi: RefPath = path): string {
  if (isRemoteToolOutput(file)) {
    return file
  }

  return absoluteWithinRoot(file, pathApi)
}

function absoluteWithinRoot(file: string, pathApi: RefPath): string {
  const resolved = resolveRef(file, pathApi)

  const relative = pathApi.relative(STORAGE_ROOT, resolved)

  if (
    relative === '..' ||
    relative.startsWith(`..${pathApi.sep}`) ||
    pathApi.isAbsolute(relative)
  ) {
    throw new Error(`Tool output path is outside the storage root: ${file}`)
  }

  return resolved
}

function resolveRef(file: string, pathApi: RefPath): string {
  if (pathApi.isAbsolute(file)) {
    return pathApi.resolve(file)
  }

  return pathApi.join(STORAGE_ROOT, ...toPosixRef(file).split('/'))
}
