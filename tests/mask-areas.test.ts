import { describe, expect, it } from 'vitest'

import {
  MASK_AREA_SHAPES,
  MASK_DRAFT_SCHEMA_VERSION,
  type MaskArea,
  maskAreaNumber,
  MaskAreaRectSchema,
  MaskAreaSchema,
  type MaskAreaShape,
  type MaskDoc,
  MaskDocSchema,
  maskRefUsages,
  maskUnionSources,
  migrateMaskDraft,
} from '@/core/mask/areas'

const area: MaskArea = {
  id: 'area-1',
  shape: 'rect',
  rect: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 },
  maskFile: null,
  refId: 'ref-1',
  refVersionId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
}

const doc: MaskDoc = {
  schemaVersion: 2,
  primaryImageId: 'image-1',
  primaryVersionId: null,
  areas: [area],
}

describe('mask area contract', () => {
  it('lists the shapes and the draft version', () => {
    const shape: MaskAreaShape = 'rect'

    expect(MASK_AREA_SHAPES).toContain(shape)
    expect(MASK_DRAFT_SCHEMA_VERSION).toBe(2)
    expect(MaskAreaRectSchema.parse(area.rect)).toEqual(area.rect)
  })

  it('parses a valid document', () => {
    expect(MaskDocSchema.parse(doc)).toEqual(doc)
    expect(MaskAreaSchema.parse(area)).toEqual(area)
  })

  it('maps an unknown shape to unknown', () => {
    const parsed = MaskAreaSchema.parse({ ...area, shape: 'oval' })

    expect(parsed.shape).toBe('unknown')
    expect(MaskAreaSchema.safeParse({ ...area, shape: 4 }).success).toBe(false)
  })

  it('numbers areas from one and returns zero for an unknown id', () => {
    expect(maskAreaNumber(doc, 'area-1')).toBe(1)
    expect(maskAreaNumber(doc, 'missing')).toBe(0)
  })

  it('counts ref usage in first-use order', () => {
    const twoAreas: MaskDoc = {
      ...doc,
      areas: [
        area,
        { ...area, id: 'area-2', shape: 'brush', rect: null, maskFile: 'mask-2.png' },
        { ...area, id: 'area-3', refId: null },
      ],
    }

    expect(maskRefUsages(twoAreas)).toEqual([{ refId: 'ref-1', count: 2 }])
    expect(maskRefUsages(doc)).toEqual([{ refId: 'ref-1', count: 1 }])
  })

  it('splits the union into rects and brush files', () => {
    const mixed: MaskDoc = {
      ...doc,
      areas: [area, { ...area, id: 'area-2', shape: 'brush', rect: null, maskFile: 'mask-2.png' }],
    }

    expect(maskUnionSources(mixed)).toEqual({
      rects: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.4 }],
      brushFiles: ['mask-2.png'],
    })
  })

  it('passes a current draft through untouched', () => {
    expect(migrateMaskDraft(doc)).toEqual(doc)
  })

  it('turns a v1 draft into brush areas in file order', () => {
    const migrated = migrateMaskDraft({
      primaryImageId: 'image-1',
      maskFiles: ['mask-a.png', 'mask-b.png'],
      maskRefIds: ['ref-1'],
    })

    expect(migrated?.schemaVersion).toBe(2)

    expect(
      migrated?.areas.map((item) => {
        return item.shape
      }),
    ).toEqual(['brush', 'brush'])

    expect(
      migrated?.areas.map((item) => {
        return item.maskFile
      }),
    ).toEqual(['mask-a.png', 'mask-b.png'])

    expect(
      migrated?.areas.map((item) => {
        return item.refId
      }),
    ).toEqual(['ref-1', null])
  })

  it('returns null for a draft without a primary image', () => {
    expect(migrateMaskDraft({ maskFiles: ['mask-a.png'] })).toBeNull()
    expect(migrateMaskDraft('nope')).toBeNull()
  })
})
