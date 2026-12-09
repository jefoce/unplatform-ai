import { createHash } from 'node:crypto'
import path from 'node:path'

/**
 * Short stable tag that ties a cache file back to its media ref.
 */
export function thumbRefTag(ref: string): string {
  return createHash('sha1').update(ref).digest('hex').slice(0, 16)
}

/**
 * Cache file path tagged with the ref, so a deleted record can drop its thumbs.
 * The hash stays first so `isOwnedName` still accepts the file.
 */
export function thumbCachePath(dir: string, ref: string, hash: string, ext: string): string {
  return path.join(dir, `${hash}.${thumbRefTag(ref)}.${ext}`)
}
