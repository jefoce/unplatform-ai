import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import {
  refVersionPreviewBox,
  refVersionPreviewSize,
  refVersionRows,
  refVersionSize,
  refVersionThumb,
} from '@/features/media-picker/references/reference-versions'

const RECORD_ID = '2f5c1d3e-4b6a-4c8d-9e0f-1a2b3c4d5e6f'

function version(
  id: string,
  parentId: string | null,
  label: string,
  createdAt: string,
): EditVersion {
  return {
    id,
    parentId,
    toolId: 'upscale',
    file: `${id}.png`,
    width: 1024,
    height: 768,
    hasAlpha: false,
    label,
    createdAt,
    status: 'completed',
  }
}

function makeStack(): EditStack {
  return {
    recordId: RECORD_ID,
    coverId: 'v3',
    versions: [
      version('v1', null, 'Original', '2026-01-01T00:00:00.000Z'),
      version('v2', 'v1', 'Upscale 2x', '2026-01-02T00:00:00.000Z'),
      version('v3', 'v2', 'Blur', '2026-01-03T00:00:00.000Z'),
    ],
  }
}

describe('refVersionRows', () => {
  it('puts the cover first and the rest newest first', () => {
    const ids = refVersionRows(makeStack(), null).map((row) => {
      return row.version.id
    })

    expect(ids).toEqual(['v3', 'v2', 'v1'])
  })

  it('puts the pinned version first', () => {
    const ids = refVersionRows(makeStack(), 'v2').map((row) => {
      return row.version.id
    })

    expect(ids).toEqual(['v2', 'v3', 'v1'])
  })

  it('labels rows like the history strip', () => {
    const rows = refVersionRows(makeStack(), 'v3')

    expect(rows[0]?.label).toBe('V3 · Blur')
    expect(rows[0]?.number).toBe(3)
  })

  it('keeps the numbered Raw model output pickable', () => {
    const stack = makeStack()

    const maskEdit = stack.versions[2]

    if (!isNil(maskEdit)) {
      maskEdit.generationId = 'generation-1'
    }

    stack.versions.push({
      ...version('v4', 'v3', 'Raw model output', '2026-01-04T00:00:00.000Z'),
      generationId: 'generation-1',
      hidden: true,
    })

    const row = refVersionRows(stack, null).find((entry) => {
      return entry.version.id === 'v4'
    })

    expect(row?.number).toBe(4)
    expect(row?.label).toBe('V4 · Raw model output')
    expect(row?.version.hidden).toBe(true)
  })
})

describe('refVersionSize', () => {
  it('prints the pixel size', () => {
    expect(refVersionSize(version('v1', null, 'Original', '2026-01-01T00:00:00.000Z'))).toBe(
      '1024 × 768',
    )
  })

  it('returns null without dimensions', () => {
    const blank = { ...version('v1', null, 'Original', '2026-01-01T00:00:00.000Z'), width: 0 }

    expect(refVersionSize(blank)).toBeNull()
  })
})

describe('refVersionPreviewSize', () => {
  it('scales a landscape version to the preview max', () => {
    const wide = {
      ...version('v1', null, 'Original', '2026-01-01T00:00:00.000Z'),
      width: 3000,
      height: 1200,
    }

    expect(refVersionPreviewSize(wide)).toEqual({ width: 480, height: 192 })
  })

  it('keeps a small version at its own size', () => {
    const small = {
      ...version('v1', null, 'Original', '2026-01-01T00:00:00.000Z'),
      width: 200,
      height: 100,
    }

    expect(refVersionPreviewSize(small)).toEqual({ width: 200, height: 100 })
  })
})

describe('refVersionPreviewBox', () => {
  it('sizes one box from the largest aspect and keeps it for every version', () => {
    const wide = {
      ...version('v1', null, 'Original', '2026-01-01T00:00:00.000Z'),
      width: 3000,
      height: 1200,
    }

    const tall = {
      ...version('v2', 'v1', 'Upscale 2x', '2026-01-02T00:00:00.000Z'),
      width: 600,
      height: 1800,
    }

    const box = refVersionPreviewBox([
      { version: tall, number: 2, label: 'V2 · Upscale 2x' },
      { version: wide, number: 1, label: 'V1 · Original' },
    ])

    expect(box).toEqual({ width: 480, height: 192 })

    expect(
      refVersionPreviewBox([
        { version: wide, number: 1, label: 'V1 · Original' },
        { version: tall, number: 2, label: 'V2 · Upscale 2x' },
      ]),
    ).toEqual(box)
  })

  it('falls back to a square box without usable sizes', () => {
    const blank = {
      ...version('v1', null, 'Original', '2026-01-01T00:00:00.000Z'),
      width: 0,
      height: 0,
    }

    expect(refVersionPreviewBox([{ version: blank, number: 1, label: 'V1 · Original' }])).toEqual({
      width: 480,
      height: 480,
    })
  })
})

describe('refVersionThumb', () => {
  it('builds a 480 wide thumb for the version ref', () => {
    const target = {
      ...version('v2', 'v1', 'Upscale 2x', '2026-01-02T00:00:00.000Z'),
      id: 'v2',
    }

    expect(refVersionThumb({ recordId: RECORD_ID, version: target, w: 480 })).toBe(
      `/api/thumbs/edits/${RECORD_ID}/v2?w=480&v=${encodeURIComponent(target.createdAt)}`,
    )
  })
})
