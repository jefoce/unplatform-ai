import { describe, expect, it } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { maskHasContent } from '@/core/tools/mask/masks'
import { areasFromMasks } from '@/features/tools/mask/mask-area-model'
import type { MaskEditorRequest } from '@/features/tools/mask/mask-editor-store'
import { resolveTarget } from '@/features/tools/mask/use-mask-target'

function version(params: { id: string; masks?: string[] }): EditVersion {
  return {
    id: params.id,
    parentId: null,
    toolId: 'clean_up',
    file: `${params.id}.png`,
    width: 240,
    height: 160,
    hasAlpha: true,
    label: 'Mask edit',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
    masks: params.masks,
  }
}

function request(overrides: Partial<MaskEditorRequest>): MaskEditorRequest {
  return {
    recordId: 'record-1',
    versionId: 'v1',
    uploadId: null,
    src: '/api/media/source.png',
    width: 240,
    height: 160,
    hasAlpha: false,
    ...overrides,
  }
}

const STACK: EditStack = {
  recordId: 'record-1',
  coverId: 'v1',
  versions: [version({ id: 'v1', masks: ['edits/mask-1.png'] })],
}

describe('clean up initial mask', () => {
  it('opens with no stored mask from the version', () => {
    const target = resolveTarget({
      request: request({ mode: 'clean-up' }),
      stack: STACK,
    })

    expect(target?.maskRefs).toEqual([])
  })

  it('keeps the stored masks for the mask editor', () => {
    const target = resolveTarget({ request: request({ mode: 'mask' }), stack: STACK })

    expect(target?.maskRefs).toHaveLength(1)
  })

  it('starts a new clean up session with zero painted pixels', () => {
    const areas = areasFromMasks({ masks: [], width: 4, height: 4 })

    const isPainted = areas.some((area) => {
      return maskHasContent(area.mask)
    })

    expect(isPainted).toBe(false)
  })
})
