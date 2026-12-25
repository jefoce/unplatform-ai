import { isNil } from 'lodash-es'

import { POSTER_WIDTHS, PREVIEW_WIDTH, THUMB_WIDTH } from '@/core/constants'
import { editCoverRef } from '@/core/edits/edit-stack-types'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { type ImageRecord } from '@/core/schemas/image-record'
import { mediaUrl, thumbUrl } from '@/lib/api/media-urls'

import { type ImageGridItem } from './history-item'

interface ThumbSrcParams {
  ref: string
  version: string
  width?: number
}

/**
 * Thumbnail URL for a ref, matching the API route.
 * The version keeps the immutable browser cache keyed to the source record.
 */
export function thumbSrc(params: ThumbSrcParams): string {
  const { ref, version, width = THUMB_WIDTH } = params

  return thumbUrl({ ref, w: width, v: version })
}

export const imageMediaSrc = (ref: string): string => {
  return mediaUrl(ref)
}

/**
 * Cover ref of the version stack, null when the card has no edits.
 */
export function recordCover(record: GenerationRecord | ImageRecord): string | null {
  if (isNil(record.edits)) {
    return null
  }

  return editCoverRef({ recordId: record.id, versionId: record.edits.coverId })
}

/**
 * Media ref for a stored video file, or its cover when an edit exists.
 */
export function videoRef(record: GenerationRecord): string {
  const cover = recordCover(record)

  if (!isNil(cover)) {
    return cover
  }

  return `videos/${record.output?.video ?? `${record.id}.mp4`}`
}

/**
 * Download URL for a stored video file, or its cover when an edit exists.
 */
export function videoSrc(record: GenerationRecord): string {
  const { edits } = record

  if (!isNil(edits?.soundRev)) {
    const { coverId: versionId, soundRev } = edits

    return mediaUrl(editCoverRef({ recordId: record.id, versionId, soundRev }))
  }

  return mediaUrl(videoRef(record))
}

/** Rounds up to the next poster bucket. */
function posterWidth(widthPx: number): number {
  return (
    POSTER_WIDTHS.find((width) => {
      return width >= widthPx
    }) ?? Math.max(...POSTER_WIDTHS)
  )
}

/** Poster thumb rounded up to a fixed bucket, defaults to the preview width. */
export function posterSrc(record: GenerationRecord, widthPx = PREVIEW_WIDTH): string | undefined {
  const cover = recordCover(record)

  if (!isNil(cover)) {
    return thumbSrc({ ref: cover, version: record.updatedAt, width: posterWidth(widthPx) })
  }

  const preview = record.output?.preview

  if (!isNil(preview) && preview !== '') {
    return thumbSrc({
      ref: `videos/${preview}`,
      version: record.updatedAt,
      width: posterWidth(widthPx),
    })
  }

  const video = record.output?.video

  if (isNil(video) || video === '') {
    return undefined
  }

  return thumbSrc({
    ref: `videos/${video}`,
    version: record.updatedAt,
    width: posterWidth(widthPx),
  })
}

/**
 * Device-pixel thumb width rounded up to the next poster width.
 * Six caches then cover the whole feed.
 */
function thumbWidthFor(mediaWidth: number, devicePixelRatio: number): number | undefined {
  if (mediaWidth <= 0) {
    return undefined
  }

  return posterWidth(mediaWidth * Math.max(devicePixelRatio, 1))
}

interface PosterForWidthParams {
  record: GenerationRecord
  mediaWidth: number
  devicePixelRatio: number
}

/** Poster sized for the rendered media width in device pixels. */
export function posterForWidth(params: PosterForWidthParams): string | undefined {
  const { record, mediaWidth, devicePixelRatio } = params

  return posterSrc(record, thumbWidthFor(mediaWidth, devicePixelRatio))
}

interface ImageThumbForWidthParams {
  item: ImageGridItem
  mediaWidth: number
  devicePixelRatio: number
}

/** Image thumb sized for the rendered media width in device pixels. */
export function imageThumbForWidth(params: ImageThumbForWidthParams): string {
  const { item, mediaWidth, devicePixelRatio } = params
  const width = thumbWidthFor(mediaWidth, devicePixelRatio)

  if (isNil(width)) {
    return item.thumbSrc
  }

  if (!isNil(item.cover)) {
    return thumbSrc({ ref: item.cover, version: item.source.updatedAt, width })
  }

  if (item.output?.status !== 'saved') {
    return item.thumbSrc
  }

  return thumbSrc({ ref: `images/${item.output.file}`, version: item.source.updatedAt, width })
}
