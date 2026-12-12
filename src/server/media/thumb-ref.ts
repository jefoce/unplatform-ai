import 'server-only'

import { createHash } from 'node:crypto'
import path from 'node:path'

/**
 * Short stable tag that ties a cache file back to its media ref.
 */
export function thumbRefTag(ref: string): string {
  return createHash('sha1').update(ref).digest('hex').slice(0, 16)
}

interface ThumbCachePathParams {
  dir: string
  ref: string
  hash: string
  ext: string
}

/**
 * Cache file path tagged with the ref, so a deleted record can drop its thumbs.
 * The hash stays first so `isOwnedName` still accepts the file.
 */
export function thumbCachePath(params: ThumbCachePathParams): string {
  const { dir, ref, hash, ext } = params

  return path.join(/*turbopackIgnore: true*/ dir, `${hash}.${thumbRefTag(ref)}.${ext}`)
}
