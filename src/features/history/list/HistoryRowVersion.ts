import { isNil } from 'lodash-es'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import { soundRevOf } from '@/core/edits/stack-summary'
import { extWithDot, mimeFromExt } from '@/core/media/media-kinds'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { mediaUrl, thumbUrl } from '@/lib/api/media-urls'

const VERSION_POSTER_WIDTH = 640

interface VersionRefParams {
  recordId: string
  version: EditVersion
}

interface VersionPosterParams extends VersionRefParams {
  width: number
}

export interface RowVersionMedia {
  src: string
  poster: string | undefined
}

interface RowVersionMediaParams {
  recordId: string
  version: EditVersion | null
  fallbackSrc: string
  fallbackPoster: string | undefined
}

/**
 * Stored file URL for one edit version.
 * The ref resolves through the edit stack, so the row player never guesses a path.
 */
function versionMediaSrc(params: VersionRefParams): string {
  const { recordId, version } = params
  const soundRev = soundRevOf(version)
  const ref = editCoverRef({ recordId, versionId: version.id, soundRev })
  const mime = mimeFromExt(extWithDot(version.file))

  return mediaUrl(ref, mime ?? undefined)
}

/**
 * Poster at the given width for one edit version.
 */
function versionPosterSrc(params: VersionPosterParams): string {
  const { recordId, version, width } = params
  const ref = editCoverRef({ recordId, versionId: version.id })

  return thumbUrl({ ref, w: width })
}

/**
 * Media and poster for the list row, switching to the viewed version.
 * Falls back to the record output while no version is selected.
 */
export function rowVersionMedia(params: RowVersionMediaParams): RowVersionMedia {
  const { recordId, version, fallbackSrc, fallbackPoster } = params

  if (isNil(version)) {
    return { src: fallbackSrc, poster: fallbackPoster }
  }

  return {
    src: versionMediaSrc({ recordId, version }),
    poster: versionPosterSrc({ recordId, version, width: VERSION_POSTER_WIDTH }),
  }
}
