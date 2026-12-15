import { isNil, uniqBy } from 'lodash-es'

import { MAX_IMAGE_PIXELS, VIDEO_MAX_PIXELS } from '../../constants'
import { parseAspect, type PixelSize } from '../../media/geometry'
import type { UpscaleScale } from '../tiling/tile-plan'
import type { ToolSizeTable } from '../tool-size-table'
import type { ToolAvailabilityEntry } from '../tool-types'

export interface UpscaleResultSize {
  width: number | null
  height: number | null
  cappedFrom: PixelSize | null
}

interface PackResultSizeParams {
  table: ToolSizeTable | null | undefined
  sourceSize: PixelSize | null
  options?: Record<string, string | number>
}

function matchingAspect(
  sizes: Readonly<Record<string, string>>,
  sourceSize: PixelSize | null,
): string | null {
  if (isNil(sourceSize) || sourceSize.height <= 0) {
    return null
  }

  const sourceRatio = sourceSize.width / sourceSize.height

  for (const key of Object.keys(sizes)) {
    const sides = parseAspect(key)

    if (isNil(sides)) {
      continue
    }

    const ratio = sides[0] / sides[1]

    if (Math.abs(ratio - sourceRatio) / sourceRatio <= 0.02) {
      return key
    }
  }

  return null
}

function chosenOption(options: Record<string, string | number>, name: string): string | null {
  for (const [key, value] of Object.entries(options)) {
    if (key !== name && !key.endsWith(`.${name}`)) {
      continue
    }

    return String(value)
  }

  return null
}

interface AspectParams {
  table: ToolSizeTable
  resolution: string
  sourceSize: PixelSize | null
  options: Record<string, string | number>
}

function chosenAspect(params: AspectParams): string | null {
  const { table, resolution, sourceSize, options } = params
  const explicit = chosenOption(options, 'aspect_ratio') ?? chosenOption(options, 'aspect')

  if (!isNil(explicit)) {
    return explicit
  }

  return matchingAspect(table.sizes[resolution] ?? {}, sourceSize)
}

function parsePixelText(raw: string | undefined): PixelSize | null {
  if (isNil(raw)) {
    return null
  }

  const match = raw.match(/^(\d+)x(\d+)$/)

  if (isNil(match)) {
    return null
  }

  return { width: Number(match[1]), height: Number(match[2]) }
}

/**
 * Result size a custom tool declares for the chosen resolution and aspect ratio.
 * Unknown when the table lacks the entry.
 */
export function packResultSize(params: PackResultSizeParams): UpscaleResultSize {
  const { table, sourceSize, options = {} } = params
  const unknown: UpscaleResultSize = { width: null, height: null, cappedFrom: null }

  if (isNil(table)) {
    return unknown
  }

  const resolution = chosenOption(options, 'resolution') ?? table.defaultResolution
  const aspect = chosenAspect({ table, resolution, sourceSize, options })

  if (isNil(aspect)) {
    return unknown
  }

  const size = parsePixelText(table.sizes[resolution]?.[aspect])

  if (isNil(size)) {
    return unknown
  }

  return { ...size, cappedFrom: null }
}

interface ToolResultSizeParams {
  source: ToolAvailabilityEntry | null
  sourceSize: PixelSize | null
  isVideo: boolean
  scale: UpscaleScale
  optionValues: Record<string, string | number>
}

export function toolResultSizeFor(params: ToolResultSizeParams): UpscaleResultSize | null {
  const { source, sourceSize, isVideo, scale, optionValues } = params

  if (isNil(sourceSize)) {
    return null
  }

  if (source?.engine === 'custom') {
    return packResultSize({ table: source.sizeTable, sourceSize, options: optionValues })
  }

  const media = isVideo ? 'video' : 'image'

  return upscaleResultSize({ source: sourceSize, scale, maxPixels: upscalePixelCap(media) })
}

type UpscaleMedia = 'image' | 'video'

interface UpscaleResultSizeParams {
  source: PixelSize
  scale: UpscaleScale
  maxPixels: number
}

/**
 * Pixel cap the server applies to one upscale output for the media kind.
 */
export function upscalePixelCap(media: UpscaleMedia): number {
  if (media === 'video') {
    return VIDEO_MAX_PIXELS
  }

  return MAX_IMAGE_PIXELS
}

/**
 * Size an upscale saves: source times scale, shrunk inside the pixel cap.
 * The server saves source * scale and refuses a source over the cap, so this
 * matches every run the menu can start.
 */
export function upscaleResultSize(params: UpscaleResultSizeParams): UpscaleResultSize {
  const { source, scale, maxPixels } = params
  const width = source.width * scale
  const height = source.height * scale
  const pixels = width * height

  if (pixels <= maxPixels) {
    return { width, height, cappedFrom: null }
  }

  const factor = Math.sqrt(maxPixels / pixels)

  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
    cappedFrom: { width, height },
  }
}

/**
 * "Result W × H", naming the uncapped size when the cap shrank it.
 */
export function upscaleResultLabel(size: UpscaleResultSize): string {
  if (isNil(size.width) || isNil(size.height)) {
    return 'Size set by the engine'
  }

  const label = `Result ${String(size.width)} × ${String(size.height)}`

  if (isNil(size.cappedFrom)) {
    return label
  }

  return `${label} (capped from ${String(size.cappedFrom.width)} × ${String(size.cappedFrom.height)})`
}

/**
 * One label for every selected size, or "Mixed sizes" when they differ.
 */
export function upscaleSummaryLabel(sizes: readonly UpscaleResultSize[]): string {
  const distinct = uniqBy(sizes, (size) => {
    return upscaleResultLabel(size)
  })

  if (distinct.length <= 1) {
    const [only] = distinct

    if (isNil(only)) {
      return 'Result size unknown'
    }

    return upscaleResultLabel(only)
  }

  return 'Mixed sizes'
}
