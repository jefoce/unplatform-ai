import 'server-only'

import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { POSTER_WIDTHS, THUMB_ENCODER_VERSION } from '@/core/constants'

import { renameOrKeepExisting } from '../fs/atomic-file'
import { tempSuffix, THUMBS_DIR } from '../paths'
import { extractPosterFrame } from './poster-frame'
import { thumbCachePath } from './thumb-ref'

const FRAME_WIDTH = Math.max(...POSTER_WIDTHS)
const inFlight = new Map<string, Promise<string>>()

interface PosterFrameParams {
  absolutePath: string
  ref: string
  mtimeMs: number
}

interface BuildFrameParams {
  absolutePath: string
  framePath: string
}

function framePathFor(params: PosterFrameParams): string {
  const { ref, mtimeMs } = params

  const hash = createHash('sha1')
    .update(`poster:${ref}:${mtimeMs}:${THUMB_ENCODER_VERSION}`)
    .digest('hex')

  return thumbCachePath(THUMBS_DIR, ref, hash, 'png')
}

async function buildFrame(params: BuildFrameParams): Promise<string> {
  const { absolutePath, framePath } = params
  const tempPath = `${framePath}${tempSuffix()}.png`

  try {
    await extractPosterFrame({ videoPath: absolutePath, width: FRAME_WIDTH, outPath: tempPath })
    await renameOrKeepExisting(tempPath, framePath)

    return framePath
  } finally {
    await fs.unlink(tempPath).catch(() => {})
  }
}

/**
 * One extracted frame per ref and mtime, shared by every width.
 * Sharp resizes the cached PNG, so ffmpeg runs once per source version.
 */
export function posterFrameFor(input: PosterFrameParams): Promise<string> {
  const framePath = framePathFor(input)
  const shared = inFlight.get(framePath)

  if (!isNil(shared)) {
    return shared
  }

  const task = fs
    .stat(framePath)
    .then(() => {
      return framePath
    })
    .catch(() => {
      return buildFrame({ absolutePath: input.absolutePath, framePath })
    })
    .finally(() => {
      inFlight.delete(framePath)
    })

  inFlight.set(framePath, task)

  return task
}
