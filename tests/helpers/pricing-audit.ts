/* eslint-disable max-lines -- audit rows share one table */

import { expect } from 'vitest'

import type { UploadsById } from '@/core/api/uploads'
import { isNonEmptyString } from '@/core/guards'
import type { ImageQuality } from '@/core/presets/image/types'
import type { VideoPreset, VideoQuality } from '@/core/presets/video/types'
import type { GenerationInput } from '@/core/schemas/generation-record'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import type { GenerationDraft } from '@/server/services/estimate-generation'
import type { ImagePrice } from '@/server/services/image-price-types'

import { required } from './required'

export const PROMPT_CHARS = 782
const PROMPT_TEXT = 'x'.repeat(PROMPT_CHARS)

export interface ImageAuditRow {
  name: string
  presetId: string
  charge: number
  isAnchor: boolean
  isExact?: boolean
  resolution: string | null
  quality: ImageQuality | null
  count?: number
  references: readonly string[]
  aspectRatio?: string
}

export const IMAGE_AUDIT_ROWS: readonly ImageAuditRow[] = [
  {
    name: 'FLUX 3.1 Image 1K 1:1',
    presetId: 'flux-3-1-image',
    charge: 0.0225,
    isAnchor: true,
    resolution: '1K',
    quality: null,
    references: [],
  },
  {
    name: 'Nano Banana 3 1K 1:1',
    presetId: 'gemini-nano-banana-3',
    charge: 0.0447,
    isAnchor: true,
    resolution: '1K',
    quality: null,
    references: [],
  },
  {
    name: 'Nano Banana 3 2K 1:1',
    presetId: 'gemini-nano-banana-3',
    charge: 0.0629,
    isAnchor: true,
    resolution: '2K',
    quality: null,
    references: [],
  },
  {
    name: 'Nano Banana 3 1K 1:1 +1 ref',
    presetId: 'gemini-nano-banana-3',
    charge: 0.0435,
    isAnchor: false,
    resolution: '1K',
    quality: null,
    references: ['ref-1'],
  },
  {
    name: 'Nano Banana 2.1 1K 1:1',
    presetId: 'gemini-nano-banana-2.1',
    charge: 0.0389,
    isAnchor: true,
    resolution: '1K',
    quality: null,
    references: [],
  },
  {
    name: 'MiniMax H3 Image 1K 1:1',
    presetId: 'minimax-h3-image',
    charge: 0.0244,
    isAnchor: false,
    resolution: '1K',
    quality: null,
    references: [],
  },
  {
    name: 'MiniMax H3 Image 2K 1:1',
    presetId: 'minimax-h3-image',
    charge: 0.0222,
    isAnchor: false,
    resolution: '2K',
    quality: null,
    references: [],
  },
  {
    name: 'MiniMax H3 Image 1K 1:1 +1 ref',
    presetId: 'minimax-h3-image',
    charge: 0.0346,
    isAnchor: false,
    resolution: '1K',
    quality: null,
    references: ['ref-1'],
  },
  {
    name: 'MiniMax H3 Image 2K 9:16 +2 refs',
    presetId: 'minimax-h3-image',
    charge: 0.03825,
    isAnchor: true,
    resolution: '2K',
    quality: null,
    references: ['ref-1', 'ref-2'],
    aspectRatio: '9:16',
  },
  {
    name: 'GPT Image 2.6 Flare low 1:1',
    presetId: 'gpt-image-2.6-flare',
    charge: 0.0256,
    isAnchor: true,
    resolution: null,
    quality: 'low',
    references: [],
  },
  {
    name: 'GPT Image 2.6 Flare medium 1:1',
    presetId: 'gpt-image-2.6-flare',
    charge: 0.0444,
    isAnchor: true,
    resolution: null,
    quality: 'medium',
    references: [],
  },
  {
    name: 'GPT Image 2.6 Sunburst medium 1:1',
    presetId: 'gpt-image-2.6-sunburst',
    charge: 0.0444,
    isAnchor: true,
    resolution: null,
    quality: 'medium',
    references: [],
  },
  {
    name: 'Muse Image 2 n=1 1:1 1K',
    presetId: 'muse-image-2',
    charge: 0.01,
    isAnchor: true,
    isExact: true,
    resolution: '1K',
    quality: null,
    count: 1,
    references: [],
  },
  {
    name: 'Muse Image 2 n=4 1:1 1K',
    presetId: 'muse-image-2',
    charge: 0.04,
    isAnchor: true,
    isExact: true,
    resolution: '1K',
    quality: null,
    count: 4,
    references: [],
  },
]

export interface ImageInputParams {
  presetId: string
  resolution: string | null
  quality: ImageQuality | null
  count?: number
  references?: readonly string[]
  aspectRatio?: string
}

export function imageGenerationInput(params: ImageInputParams): ImageGenerationInput {
  const references = params.references ?? []

  return {
    presetId: params.presetId,
    prompt: PROMPT_TEXT,
    count: params.count ?? 1,
    aspectRatio: params.aspectRatio ?? '1:1',
    resolution: params.resolution,
    quality: params.quality,
    background: null,
    references: [...references],
    seed: null,
  }
}

export function auditImageInput(row: ImageAuditRow): ImageGenerationInput {
  return imageGenerationInput({
    presetId: row.presetId,
    resolution: row.resolution,
    quality: row.quality,
    count: row.count,
    references: row.references,
    aspectRatio: row.aspectRatio,
  })
}

function imageUpload(id: string): UploadItem {
  return {
    id,
    source: 'file',
    kind: 'image',
    mime: 'image/png',
    ext: 'png',
    originalName: `${id}.png`,
    sizeBytes: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
  }
}

function imageUploads(ids: readonly string[]): UploadsById {
  return Object.fromEntries(
    ids.map((id) => {
      return [id, imageUpload(id)]
    }),
  )
}

export interface VideoDraftParams {
  preset: VideoPreset
  resolution: string
  duration: number
  quality: VideoQuality | null
  references?: readonly string[]
  audio?: boolean
}

export function videoDraft(params: VideoDraftParams): GenerationDraft {
  const { preset, resolution, duration, quality } = params
  const references = params.references ?? []
  const tab = references.length > 0 ? 'references' : 'frames'

  const input: GenerationInput = {
    presetId: preset.id,
    tab,
    prompt: 'a cat',
    audio: params.audio ?? preset.audio.default,
    duration,
    aspectRatio: '16:9',
    resolution,
    quality,
    frames: { start: null, end: null },
    references: [...references],
    seed: null,
  }

  return { preset, input, uploads: imageUploads(references) }
}

export function expectAuditRow(row: ImageAuditRow, price: ImagePrice): void {
  const usd = required(price.quote.usd, `${row.name} usd`)
  const difference = Math.abs(usd - row.charge)
  const isWithinFivePercent = difference <= row.charge * 0.05
  const isApproximateWithReason = price.quote.isApproximate && isNonEmptyString(price.quote.reason)
  const reason = price.quote.reason ?? ''

  expect(
    isWithinFivePercent || isApproximateWithReason,
    `${row.name}: usd ${String(usd)} vs charge ${String(row.charge)}, approximate=${String(price.quote.isApproximate)}, reason=${reason}`,
  ).toBe(true)

  if (row.isExact === true) {
    expect(price.quote.isApproximate, row.name).toBe(false)
    expect(price.quote.reason ?? null, row.name).toBeNull()
  }
}

export function expectAnchorWithinFivePercent(row: ImageAuditRow, price: ImagePrice): void {
  const usd = required(price.quote.usd, `${row.name} usd`)
  const difference = Math.abs(usd - row.charge)

  expect(
    difference,
    `${row.name}: usd ${String(usd)} vs charge ${String(row.charge)}`,
  ).toBeLessThanOrEqual(row.charge * 0.05)
}
