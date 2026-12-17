import { describe, expect, it } from 'vitest'

import type { MaskArea } from '@/core/mask/areas'
import type { EditStack } from '@/core/schemas/edit-stack'
import type { MaskEditorRequest } from '@/features/tools/mask/mask-editor-store'
import { resolveTarget } from '@/features/tools/mask/use-mask-target'

const RECORD_AREA: MaskArea = {
  id: 'area-1',
  shape: 'brush',
  rect: null,
  maskFile: 'record-mask',
  refId: null,
  refVersionId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
}

const STACK: EditStack = {
  recordId: 'record-1',
  coverId: 'version-mask',
  versions: [
    {
      id: 'version-root',
      parentId: null,
      toolId: 'mask',
      file: 'edits/record-1/root.png',
      width: 512,
      height: 512,
      hasAlpha: false,
      label: 'Original',
      createdAt: '2026-01-01T00:00:00.000Z',
      status: 'completed',
    },
    {
      id: 'version-mask',
      parentId: 'version-root',
      toolId: 'mask',
      file: 'edits/record-1/mask.png',
      width: 512,
      height: 512,
      hasAlpha: false,
      masks: ['edits/record-1/mask-a.png'],
      label: 'Mask edit',
      createdAt: '2026-01-01T00:00:01.000Z',
      status: 'completed',
    },
  ],
}

function request(versionId: string): MaskEditorRequest {
  return {
    recordId: 'record-1',
    versionId,
    uploadId: null,
    src: 'record-1.png',
    width: 512,
    height: 512,
    hasAlpha: false,
    maskAreas: [RECORD_AREA],
    presetId: 'seedream-5-0-flash',
  }
}

describe('resolveTarget version masks', () => {
  it('opens a version without its own mask with no masks and no record areas', () => {
    const target = resolveTarget({ request: request('version-root'), stack: STACK })

    expect(target?.maskRefs).toEqual([])
    expect(target?.maskAreas).toEqual([])
  })

  it('opens a mask version with exactly its own masks and the cover areas', () => {
    const target = resolveTarget({ request: request('version-mask'), stack: STACK })

    expect(target?.maskRefs).toHaveLength(1)
    expect(target?.maskRefs[0]).toContain('mask-a.png')
    expect(target?.maskAreas).toEqual([RECORD_AREA])
  })

  it('never falls back to the cover masks for a version not in the stack', () => {
    const target = resolveTarget({ request: request('stale-run'), stack: STACK })

    expect(target?.maskRefs).toEqual([])
  })

  it('opens the cover version when the id is a tool id shared by several versions', () => {
    const target = resolveTarget({ request: request('mask'), stack: STACK })

    expect(target?.versionId).toBe('version-mask')
    expect(target?.maskRefs).toHaveLength(1)
  })

  it('restores masks stored on the original cover before any edit', () => {
    const rootCover: EditStack = {
      recordId: 'record-1',
      coverId: 'version-root',
      versions: [
        {
          id: 'version-root',
          parentId: null,
          toolId: 'mask',
          file: 'edits/record-1/root.png',
          width: 512,
          height: 512,
          hasAlpha: false,
          masks: ['edits/record-1/root-a.png', 'edits/record-1/root-b.png'],
          label: 'Original',
          createdAt: '2026-01-01T00:00:00.000Z',
          status: 'completed',
        },
      ],
    }

    const target = resolveTarget({ request: request('version-root'), stack: rootCover })

    expect(target?.maskRefs).toHaveLength(2)
    expect(target?.maskAreas).toEqual([RECORD_AREA])
  })
})

const MATTING_STACK: EditStack = {
  recordId: 'record-1',
  coverId: 'version-matting',
  versions: [
    {
      id: 'version-source',
      parentId: null,
      toolId: 'original',
      file: 'edits/record-1/source.png',
      width: 512,
      height: 512,
      hasAlpha: true,
      label: 'Original',
      createdAt: '2026-01-01T00:00:00.000Z',
      status: 'completed',
    },
    {
      id: 'version-matting',
      parentId: 'version-source',
      toolId: 'tool-run-1',
      file: 'edits/record-1/matting.png',
      width: 512,
      height: 512,
      hasAlpha: true,
      masks: ['edits/record-1/matting-mask.png'],
      label: 'Remove background',
      createdAt: '2026-01-01T00:00:01.000Z',
      status: 'completed',
    },
  ],
}

describe('resolveTarget new mask seed', () => {
  it('starts an RGBA source mask empty', () => {
    const target = resolveTarget({ request: request('version-source'), stack: MATTING_STACK })

    expect(target?.hasAlpha).toBe(true)
    expect(target?.maskRefs).toEqual([])
  })

  it('starts a matting result mask empty instead of seeding its stored tool masks', () => {
    const target = resolveTarget({ request: request('version-matting'), stack: MATTING_STACK })

    expect(target?.maskRefs).toEqual([])
    expect(target?.maskAreas).toEqual([])
  })
})
