import { z } from 'zod'

export const MASK_AREA_SHAPES = ['rect', 'brush'] as const

export type MaskAreaShape = (typeof MASK_AREA_SHAPES)[number]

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
}

export interface MaskDoc {
  schemaVersion: typeof MASK_DRAFT_SCHEMA_VERSION
  primaryImageId: string
  primaryVersionId: string | null
  areas: MaskArea[]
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
    shape: z.enum(MASK_AREA_SHAPES),
    rect: MaskAreaRectSchema.nullable(),
    maskFile: z.string().min(1).nullable(),
    refId: z.string().min(1).nullable(),
    refVersionId: z.string().min(1).nullable(),
    createdAt: z.string().min(1),
  })
  .loose()

export const MaskDocSchema = z
  .object({
    schemaVersion: z.literal(MASK_DRAFT_SCHEMA_VERSION),
    primaryImageId: z.string().min(1),
    primaryVersionId: z.string().min(1).nullable(),
    areas: z.array(MaskAreaSchema),
  })
  .loose()

export function maskAreaNumber(_doc: MaskDoc, _areaId: string): number {
  throw new Error('TODO maskAreaNumber')
}

export function maskRefUsages(_doc: MaskDoc): MaskRefUsage[] {
  throw new Error('TODO maskRefUsages')
}

export function maskUnionSources(_doc: MaskDoc): MaskUnionSources {
  throw new Error('TODO maskUnionSources')
}

export function migrateMaskDraft(_value: unknown): MaskDoc | null {
  throw new Error('TODO migrateMaskDraft')
}
