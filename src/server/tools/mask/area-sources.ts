import 'server-only'

import { isNil, uniq } from 'lodash-es'

import type { MaskAreaRect } from '@/core/mask/areas'
import type { MaskRegion } from '@/core/mask/regions'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { combineMasks, MASK_COLOR_HEX, MASK_COLORS } from '@/core/tools/mask/masks'

import { pngDataUrlToBuffer } from '../../masks/files'
import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { resolveUploadSource } from '../../uploads/upload-source'
import { encodeMaskPng } from './image'
import { maskAreaRect, readMaskRaw } from './pixels'

export interface MaskAreaSource {
  png: Buffer
  color: string
  rect: MaskAreaRect
  refId: string | null
  refFile: string | null
  refIndex: number | null
}

export interface MaskAreaSourcesParams {
  input: ImageGenerationInput
  referenceIds: readonly string[]
  isRefFileNeeded: boolean
}

async function refFilesFor(refIds: readonly string[]): Promise<Map<string, string>> {
  const files = new Map<string, string>()

  await Promise.all(
    refIds.map(async (refId) => {
      const source = await resolveUploadSource(refId)

      files.set(refId, source.file)
    }),
  )

  return files
}

/**
 * Stored mask PNGs in region order, with the ref each area links to.
 */
interface SourceForParams {
  region: MaskRegion
  dataUrl: string
  offset: number
  referenceIds: readonly string[]
  files: Map<string, string>
}

async function sourceFor(params: SourceForParams): Promise<MaskAreaSource | null> {
  const { region, dataUrl, offset, referenceIds, files } = params
  const refId = region.refIds[0]
  const png = pngDataUrlToBuffer(dataUrl)
  const rect = await maskAreaRect(png)

  if (isNil(rect)) {
    return null
  }

  let refFile: string | null = null
  let refIndex: number | null = null

  if (!isNil(refId)) {
    refFile = files.get(refId) ?? null

    const position = referenceIds.indexOf(refId)

    if (position >= 0) {
      refIndex = position + 1
    }
  }

  return {
    png,
    color: MASK_COLOR_HEX[MASK_COLORS[offset] ?? 'accent'],
    rect,
    refId: refId ?? null,
    refFile,
    refIndex,
  }
}

/**
 * Stored mask PNGs in region order, with the ref each area links to.
 */
export async function maskAreaSources(params: MaskAreaSourcesParams): Promise<MaskAreaSource[]> {
  const { input, referenceIds, isRefFileNeeded } = params
  const regions = input.maskMode?.regions ?? []
  const urls = input.masks ?? []

  const refIds = regions.flatMap((region) => {
    const refId = region.refIds[0]

    if (isNil(refId)) {
      return []
    }

    return [refId]
  })

  let files = new Map<string, string>()

  if (isRefFileNeeded) {
    files = await refFilesFor(uniq(refIds))
  }

  const sources: MaskAreaSource[] = []

  for (const [offset, region] of regions.entries()) {
    const dataUrl = urls[offset]

    if (isNil(dataUrl)) {
      continue
    }

    const source = await sourceFor({ region, dataUrl, offset, referenceIds, files })

    if (!isNil(source)) {
      sources.push(source)
    }
  }

  return sources
}

/**
 * One PNG holding every area, for a model that takes a single mask.
 */
export async function unionMaskPng(sources: readonly MaskAreaSource[]): Promise<Buffer> {
  const first = sources[0]

  if (isNil(first)) {
    throw new Error('A union mask needs at least one area')
  }

  const { width, height } = await sharpQueue.run(() => {
    return sharp(first.png, SHARP_INPUT_OPTIONS).metadata()
  })

  if (isNil(width) || isNil(height)) {
    throw new Error('A union mask needs a sized mask PNG')
  }

  const alphas = await Promise.all(
    sources.map((source) => {
      return readMaskRaw({ png: source.png, width, height })
    }),
  )

  return encodeMaskPng({ mask: combineMasks(alphas, width * height), width, height })
}
