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

  it('rejects an unknown shape', () => {
    expect(MaskAreaSchema.safeParse({ ...area, shape: 'oval' }).success).toBe(false)
  })

  it('has TODO bodies', () => {
    expect(() => {
      maskAreaNumber(doc, 'area-1')
    }).toThrow('TODO maskAreaNumber')

    expect(() => {
      maskRefUsages(doc)
    }).toThrow('TODO maskRefUsages')

    expect(() => {
      maskUnionSources(doc)
    }).toThrow('TODO maskUnionSources')

    expect(() => {
      return migrateMaskDraft(doc)
    }).toThrow('TODO migrateMaskDraft')
  })
})
