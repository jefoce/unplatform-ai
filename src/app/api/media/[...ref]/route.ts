import fs from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { isNil } from 'lodash-es'

import { extWithDot, isImportExt } from '@/core/media/media-kinds'
import type { MediaKind } from '@/core/media/media-types'
import { HttpError } from '@/server/errors'
import { type ResolvedMediaRef, resolveMediaRef } from '@/server/fs/media-ref'
import { streamFile } from '@/server/fs/range-response'
import { errorResponse, jsonError, type PathRouteContext } from '@/server/http'
import { CompatError, type CompatMedia, getCompatMedia } from '@/server/media/compat'
import { getHeicPreview } from '@/server/media/heic'
import { assertLocalRequest } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

/**
 * E2E only: holds the media response so the thumb-first paint can be checked.
 */
const slowMediaEnv = process.env.E2E === '1' ? process.env.E2E_SLOW_MEDIA_MS : undefined
const slowMediaMs = Number(slowMediaEnv ?? 0)

async function slowTestResponse(): Promise<void> {
  if (slowMediaMs > 0) {
    await delay(slowMediaMs)
  }
}

/**
 * Video names are immutable uuids, uploads and folders can change.
 */
function cacheControlFor(ref: string, isCompat: boolean): string {
  if (isCompat) {
    return 'private, max-age=3600'
  }

  if (ref.startsWith('videos/') || ref.startsWith('downloads/')) {
    return 'private, max-age=31536000, immutable'
  }

  return 'private, max-age=0, must-revalidate'
}

interface MediaPathParams {
  media: ResolvedMediaRef
  target: CompatMedia | null
}

async function mediaPathFor(params: MediaPathParams): Promise<string> {
  const { media, target } = params

  if (!isNil(target)) {
    return target.path
  }

  if (media.kind !== 'image' || !isImportExt(extWithDot(media.absolutePath))) {
    return media.absolutePath
  }

  const source = await fs.stat(media.absolutePath).catch(() => {
    return null
  })

  if (isNil(source)) {
    throw new HttpError(404, 'File not found')
  }

  const preview = await getHeicPreview({
    ref: media.ref,
    absolutePath: media.absolutePath,
    mtimeMs: source.mtimeMs,
  })

  return preview.filePath
}

export async function GET(request: Request, { params }: PathRouteContext) {
  try {
    assertLocalRequest(request)
    const { ref } = await params

    await slowTestResponse()

    const media = await resolveMediaRef(ref)
    const search = new URL(request.url).searchParams
    const isDownload = search.get('download') === '1'
    let compatKind: Exclude<MediaKind, 'image'> | null = null

    if (search.get('compat') === '1' && media.kind !== 'image') {
      compatKind = media.kind
    }

    let target: CompatMedia | null = null

    if (!isNil(compatKind)) {
      target = await getCompatMedia({
        absPath: media.absolutePath,
        kind: compatKind,
        ref: media.ref,
      })
    }

    const absPath = await mediaPathFor({ media, target })
    const name = path.basename(media.absolutePath)
    const downloadName = isDownload ? name : undefined

    const response = await streamFile({
      absPath,
      request,
      opts: {
        downloadName,
        cacheControl: cacheControlFor(media.ref, Boolean(target)),
      },
    })

    if (response.status === 404) {
      return jsonError({ status: 404, error: 'File not found' })
    }

    return response
  } catch (error) {
    if (error instanceof CompatError) {
      return jsonError({ status: error.status, error: error.message })
    }

    return errorResponse(error)
  }
}
