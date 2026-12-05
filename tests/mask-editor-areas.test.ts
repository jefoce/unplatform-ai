import { beforeEach, describe, expect, it } from 'vitest'

import type { MaskArea } from '@/core/mask/areas'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'
import { areasFromMasks } from '@/features/tools/mask/mask-area-model'
import type { MaskEditorRequest } from '@/features/tools/mask/mask-editor-store'
import { resolveTarget } from '@/features/tools/mask/use-mask-target'

const AREA: MaskArea = {
  id: 'area-1',
  shape: 'rect',
  rect: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 },
  maskFile: 'file-1',
  refId: 'ref-1',
  refVersionId: 'version-1',
  createdAt: '2026-01-01T00:00:00.000Z',
}

beforeEach(() => {
  useMaskRegionsStore.setState({ regions: [] })
})

describe('areasFromMasks', () => {
  it('restores each area ref, ref version and rect from the document', () => {
    const mask = new Uint8Array([0, 255, 0, 0])

    const [area] = areasFromMasks({
      masks: [mask],
      width: 2,
      height: 2,
      sourceAreas: [AREA],
    })

    expect(area?.shape).toBe('rect')
    expect(area?.rect).toEqual(AREA.rect)
    expect(area?.refId).toBe('ref-1')
    expect(area?.refVersionId).toBe('version-1')
    expect(area?.mask).toEqual(mask)
  })
})

describe('resolveTarget for an upload', () => {
  it('carries the saved mask areas into the editor target', () => {
    const request: MaskEditorRequest = {
      recordId: null,
      versionId: null,
      uploadId: 'upload-1',
      src: '/api/media/uploads/upload-1',
      width: 2,
      height: 2,
      maskAreas: [AREA],
    }

    const target = resolveTarget({ request, stack: null })

    expect(target?.maskAreas).toEqual([AREA])
  })
})
