import { isNil, isPlainObject, uniq } from 'lodash-es'
import { z } from 'zod'

import { storedEnum } from '../schemas/stored-enum'
import { MASK_BLENDING_MODES, type MaskBlending } from './blending'

export const MASK_AREA_SHAPES = ['rect', 'brush'] as const

export type MaskAreaShape = (typeof MASK_AREA_SHAPES)[number] | 'unknown'

export const MASK_DRAFT_SCHEMA_VERSION = 2

export interface MaskAreaRect {
  x: number
  y: number
  w: number
  h: number
}

export interface MaskArea {
  id: string
  shape: MaskAreaShape
  rect: MaskAreaRect | null
  maskFile: string | null
  refId: string | null
  refVersionId: string | null
  createdAt: string
  prompt?: string
}

export interface MaskDoc {
  schemaVersion: typeof MASK_DRAFT_SCHEMA_VERSION
  primaryImageId: string
  primaryVersionId: string | null
  areas: MaskArea[]
  blending?: MaskBlending
}

export interface MaskRefUsage {
  refId: string
  count: number
}

export interface MaskUnionSources {
  rects: MaskAreaRect[]
  brushFiles: string[]
}

export const MaskAreaRectSchema = z
  .object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    w: z.number().min(0).max(1),
    h: z.number().min(0).max(1),
  })
  .loose()

export const MaskAreaSchema = z
  .object({
    id: z.string().min(1),
    shape: storedEnum(MASK_AREA_SHAPES),
    rect: MaskAreaRectSchema.nullable(),
    maskFile: z.string().min(1).nullable(),
    refId: z.string().min(1).nullable(),
    refVersionId: z.string().min(1).nullable(),
    createdAt: z.string().min(1),
    prompt: z.string().optional(),
  })
  .loose()

export const MaskDocSchema = z
  .object({
    schemaVersion: z.literal(MASK_DRAFT_SCHEMA_VERSION),
    primaryImageId: z.string().min(1),
    primaryVersionId: z.string().min(1).nullable(),
    areas: z.array(MaskAreaSchema),
    blending: z.enum(MASK_BLENDING_MODES).optional(),
  })
  .loose()

/**
 * A stored mask document, typed as the plain MaskDoc the app uses.
 */
export const MaskDocValueSchema = z.custom<MaskDoc>((value) => {
  return MaskDocSchema.safeParse(value).success
})

const MaskDraftV1Schema = z
  .object({
    primaryImageId: z.string().min(1).optional(),
    maskPrimaryImageId: z.string().min(1).optional(),
    primaryVersionId: z.string().min(1).nullable().optional(),
    maskRefIds: z.array(z.string().min(1)).optional(),
    maskFiles: z.array(z.string().min(1)).optional(),
    updatedAt: z.string().min(1).optional(),
  })
  .loose()

/**
 * Drafts saved before the area model carried no timestamp of their own.
 */
const LEGACY_CREATED_AT = new Date(0).toISOString()

export function maskAreaNumber(doc: MaskDoc, areaId: string): number {
  return (
    doc.areas.findIndex((area) => {
      return area.id === areaId
    }) + 1
  )
}

/**
 * Refs in first-use order with the number of areas that point at each.
 */
export function maskRefUsages(doc: MaskDoc): MaskRefUsage[] {
  const counts = new Map<string, number>()

  for (const area of doc.areas) {
    if (!isNil(area.refId)) {
      counts.set(area.refId, (counts.get(area.refId) ?? 0) + 1)
    }
  }

  return [...counts].map(([refId, count]) => {
    return { refId, count }
  })
}

export interface MaskUploadInput {
  references?: readonly string[]
  maskPrimaryImageId?: string | null
  maskRefIds?: readonly string[]
  maskDoc?: MaskDoc | null
}

/**
 * Every upload id one image input carries, mask source and refs included.
 */
export function maskUploadIds(input: MaskUploadInput): string[] {
  const ids = [...(input.references ?? []), ...(input.maskRefIds ?? [])]

  if (!isNil(input.maskDoc)) {
    for (const usage of maskRefUsages(input.maskDoc)) {
      ids.push(usage.refId)
    }
  }

  if (!isNil(input.maskPrimaryImageId)) {
    ids.push(input.maskPrimaryImageId)
  }

  return uniq(ids)
}

/**
 * Shapes that the union sends to a model without per-area masks.
 */
export function maskUnionSources(doc: MaskDoc): MaskUnionSources {
  const rects: MaskAreaRect[] = []
  const brushFiles: string[] = []

  for (const area of doc.areas) {
    if (!isNil(area.rect)) {
      rects.push(area.rect)
    }

    if (!isNil(area.maskFile)) {
      brushFiles.push(area.maskFile)
    }
  }

  return { rects, brushFiles }
}

/**
 * Reads the current draft, or turns a v1 `maskFiles` draft into brush areas.
 * Returns null for anything it cannot trust.
 */
export function migrateMaskDraft(value: unknown): MaskDoc | null {
  if (!isPlainObject(value)) {
    return null
  }

  const current = MaskDocSchema.safeParse(value)

  if (current.success) {
    return current.data
  }

  const legacy = MaskDraftV1Schema.safeParse(value)

  if (!legacy.success) {
    return null
  }

  const primaryImageId = legacy.data.primaryImageId ?? legacy.data.maskPrimaryImageId

  if (isNil(primaryImageId)) {
    return null
  }

  const maskRefIds = legacy.data.maskRefIds ?? []
  const createdAt = legacy.data.updatedAt ?? LEGACY_CREATED_AT

  return {
    schemaVersion: MASK_DRAFT_SCHEMA_VERSION,
    primaryImageId,
    primaryVersionId: legacy.data.primaryVersionId ?? null,
    areas: (legacy.data.maskFiles ?? []).map((maskFile, offset) => {
      return {
        id: `area-${offset + 1}`,
        shape: 'brush',
        rect: null,
        maskFile,
        refId: maskRefIds[offset] ?? null,
        refVersionId: null,
        createdAt,
      }
    }),
  }
}
