import 'server-only'

import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { sortBy, sumBy } from 'lodash-es'

import {
  THUMB_ENCODER_VERSION,
  THUMB_TOUCH_MS,
  THUMB_UNUSED_DAYS,
  THUMBS_MAX_BYTES,
  THUMBS_TARGET_BYTES,
} from '@/core/constants'
import { extWithDot, isImportExt } from '@/core/media/media-kinds'
import type { MediaKind } from '@/core/media/media-types'

import { HttpError } from '../errors'
import { writeFileAtomic } from '../fs/atomic-file'
import { isOwnedName, removeOwnedFile } from '../fs/json-file'
import { THUMBS_DIR } from '../paths'
import { createLimiter } from '../sync/limiter'
import { convertHeicToJpeg } from './heic'
import { posterFrameFor } from './poster-cache'
import { posterWidthFor } from './poster-width'
import { thumbCachePath } from './thumb-ref'
import { encodeWebpUnderCap } from './webp-cap'

export class ThumbUnavailableError extends HttpError {
  constructor() {
    super(404, 'Thumbnail unavailable')
  }
}

export interface ThumbInput {
  ref: string
  absolutePath: string
  kind: MediaKind
  mtimeMs: number
  width: number
}

export interface ThumbResult {
  filePath: string
  contentType: 'image/webp'
}

// FIFO, so visible-first ordering is not implemented. Requests run in arrival order.
const MAX_CONCURRENT = 2
const limiter = createLimiter('thumbQueue', MAX_CONCURRENT)
const inFlight = new Map<string, Promise<ThumbResult>>()

interface ThumbCacheKeyParams {
  ref: string
  mtimeMs: number
  width: number
  encoderVersion?: number
}

/** Cache file hash. The encoder version makes old soft thumbs miss. */
export function thumbCacheKey(params: ThumbCacheKeyParams): string {
  const { ref, mtimeMs, width, encoderVersion = THUMB_ENCODER_VERSION } = params

  return createHash('sha1').update(`${ref}:${mtimeMs}:${width}:${encoderVersion}`).digest('hex')
}

export async function getThumbnail(input: ThumbInput): Promise<ThumbResult> {
  if (input.kind === 'audio') {
    throw new ThumbUnavailableError()
  }

  const width = posterWidthFor(input.width)

  const hash = thumbCacheKey({ ref: input.ref, mtimeMs: input.mtimeMs, width })
  const filePath = thumbCachePath({ dir: THUMBS_DIR, ref: input.ref, hash, ext: 'webp' })

  await fs.mkdir(THUMBS_DIR, { recursive: true })

  const stats = await fs.stat(filePath).catch(() => {
    return null
  })

  if (stats) {
    // Touch at most once a day, so the sweep keeps hot files without churning mtime.
    if (Date.now() - stats.mtimeMs >= THUMB_TOUCH_MS) {
      await fs.utimes(filePath, new Date(), new Date()).catch(() => {})
    }

    return { filePath, contentType: 'image/webp' }
  }

  const shared = inFlight.get(hash)

  if (shared) {
    return shared
  }

  const task = createThumb({ input, width, filePath }).finally(() => {
    inFlight.delete(hash)
  })

  inFlight.set(hash, task)

  return task
}

interface CreateThumbParams {
  input: ThumbInput
  width: number
  filePath: string
}

async function createThumb(params: CreateThumbParams): Promise<ThumbResult> {
  const { input, width, filePath } = params

  const buffer = await limiter.run(() => {
    if (input.kind === 'image') {
      return renderImage(input.absolutePath, width)
    }

    return renderVideo({ input, width })
  })

  await writeFileAtomic(filePath, buffer)

  return { filePath, contentType: 'image/webp' }
}

async function renderImage(absPath: string, width: number): Promise<Buffer> {
  let input: string | Buffer = absPath

  if (isImportExt(extWithDot(absPath))) {
    const converted = await convertHeicToJpeg(absPath)

    input = converted.bytes
  }

  const capped = await encodeWebpUnderCap({ input, width })

  return capped.buffer
}

interface RenderVideoParams {
  input: ThumbInput
  width: number
}

async function renderVideo(params: RenderVideoParams): Promise<Buffer> {
  const { input, width } = params

  const frame = await posterFrameFor({
    absolutePath: input.absolutePath,
    ref: input.ref,
    mtimeMs: input.mtimeMs,
  })

  const capped = await encodeWebpUnderCap({ input: frame, width })

  return capped.buffer
}

interface SweepThumbsParams {
  dir?: string
  maxBytes?: number
  targetBytes?: number
}

/**
 * Deletes thumbs unused for 30 days, then trims the rest oldest-first while the
 * folder is over the size cap. Returns the number of files removed.
 */
export async function sweepThumbs(params: SweepThumbsParams = {}): Promise<number> {
  const {
    dir = THUMBS_DIR,
    maxBytes = THUMBS_MAX_BYTES,
    targetBytes = THUMBS_TARGET_BYTES,
  } = params

  const cutoff = Date.now() - THUMB_UNUSED_DAYS * 86_400_000
  const collected = await collectThumbs({ dir, cutoff })
  const total = sumBy(collected.files, 'size')

  if (total <= maxBytes) {
    return collected.removed
  }

  return collected.removed + (await trimThumbs({ files: collected.files, total, targetBytes }))
}

interface ThumbFile {
  file: string
  size: number
  mtimeMs: number
}

interface CollectThumbsParams {
  dir: string
  cutoff: number
}

interface CollectedThumbs {
  files: ThumbFile[]
  removed: number
}

async function collectThumbs(params: CollectThumbsParams): Promise<CollectedThumbs> {
  const { dir, cutoff } = params

  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => {
    return []
  })

  const files: ThumbFile[] = []
  let removed = 0

  for (const entry of entries) {
    if (!entry.isFile()) {
      continue
    }

    if (!isOwnedName(entry.name)) {
      continue
    }

    const file = path.join(dir, entry.name)

    const stats = await fs.stat(file).catch(() => {
      return null
    })

    if (!stats) {
      continue
    }

    if (stats.mtimeMs < cutoff) {
      const didRemove = await removeThumb(file)

      if (didRemove) {
        removed += 1
      }

      continue
    }

    files.push({ file, size: stats.size, mtimeMs: stats.mtimeMs })
  }

  return { files, removed }
}

/** Removes one thumb without letting a single failure stop the sweep. */
async function removeThumb(file: string): Promise<boolean> {
  try {
    await removeOwnedFile(file)

    return true
  } catch (error) {
    console.warn('[unplatform-ai] thumb cleanup failed', error)

    return false
  }
}

interface TrimThumbsParams {
  files: ThumbFile[]
  total: number
  targetBytes: number
}

async function trimThumbs(params: TrimThumbsParams): Promise<number> {
  const { files, total: startTotal, targetBytes } = params
  let total = startTotal
  let removed = 0

  for (const item of sortBy(files, 'mtimeMs')) {
    if (total <= targetBytes) {
      break
    }

    if (!isOwnedName(item.file)) {
      continue
    }

    const didRemove = await removeThumb(item.file)

    if (didRemove) {
      total -= item.size
      removed += 1
    }
  }

  return removed
}
