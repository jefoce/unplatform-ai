import { isEmpty } from 'lodash-es'

import { THUMB_WIDTH } from '@/core/constants'
import { isNonEmptyString } from '@/core/guards'
import { canPlay } from '@/lib/media-support'

import { withQuery } from './query'

const encodeRef = (ref: string): string => {
  return ref.split('/').map(encodeURIComponent).join('/')
}

interface ThumbUrlParams {
  ref: string
  w?: number
  isBlurred?: boolean
  v?: string
}

/** Media stream URL, routed through the compat copy when the MIME cannot play. */
export function mediaUrl(ref: string, mime?: string): string {
  const [pathRef = ref, query = ''] = ref.split('?')
  const base = `/api/media/${encodeRef(pathRef)}`
  const isPlainUrl = isEmpty(query)

  const plainUrl = isPlainUrl ? base : `${base}?${query}`

  if (!isNonEmptyString(mime) || canPlay(mime)) {
    return plainUrl
  }

  const params = new URLSearchParams(query)

  params.set('compat', '1')

  return `${base}?${params.toString()}`
}

/** Thumbnail URL for a ref, encoding each path segment. */
export function thumbUrl(params: ThumbUrlParams): string {
  const { ref, w = THUMB_WIDTH, isBlurred = false, v } = params
  const blur = isBlurred ? 1 : undefined

  return withQuery(`/api/thumbs/${encodeRef(ref)}`, { w, blur, v })
}

/** Marks an existing thumb URL as the blurred stage backdrop. */
export function blurThumbUrl(src: string): string {
  const [pathRef = src, query = ''] = src.split('?')

  return withQuery(pathRef, { ...Object.fromEntries(new URLSearchParams(query)), blur: 1 })
}

/** Download URL for a stored media ref, forcing an attachment. */
export function downloadRefUrl(ref: string): string {
  const [pathRef = ref] = ref.split('?')

  return `/api/media/${encodeRef(pathRef)}?download=1`
}

/** Download URL for a stored video file, optionally forcing a download. */
export function downloadMediaUrl(file: string, isDownload = false): string {
  if (isDownload) {
    return downloadRefUrl(`downloads/${file}`)
  }

  return `/api/media/downloads/${file}`
}

export function uploadThumbUrl(id: string, width = 160): string {
  return `/api/thumbs/uploads/${id}?w=${width}`
}
