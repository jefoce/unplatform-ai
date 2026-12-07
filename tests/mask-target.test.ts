import { describe, expect, it } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { MaskEditorRequest } from '@/features/tools/mask/mask-editor-store'
import { resolveTarget } from '@/features/tools/mask/use-mask-target'

function version(params: {
  id: string
  label: string
  status?: EditVersion['status']
}): EditVersion {
  const { id, label, status } = params

  return {
    id,
    parentId: null,
    toolId: 'upscale',
    file: `${id}.png`,
    width: 240,
    height: 160,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: status ?? 'completed',
  }
}

function request(overrides: Partial<MaskEditorRequest>): MaskEditorRequest {
  return {
    recordId: 'record-1',
    versionId: null,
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
  coverId: 'v3',
  versions: [
    version({ id: 'v1', label: 'Original' }),
    version({ id: 'v2', label: 'Upscale 4x' }),
    version({ id: 'v3', label: 'Mask edit' }),
  ],
}

describe('resolveTarget', () => {
  it('keeps a version id that exists in the stack', () => {
    const target = resolveTarget({ request: request({ versionId: 'v2' }), stack: STACK })

    expect(target?.versionId).toBe('v2')
  })

  it('reads the cover version when the id is a run id', () => {
    const target = resolveTarget({
      request: request({ versionId: 'tool-run-1' }),
      stack: STACK,
    })

    expect(target?.versionId).toBe('v3')
  })

  it('reads the saved output when the stack has not loaded', () => {
    const target = resolveTarget({ request: request({ versionId: null }), stack: null })

    expect(target?.versionId).toBeNull()
    expect(target?.label).toBe('saved output')
  })

  it('reads an upload source', () => {
    const target = resolveTarget({
      request: request({ recordId: null, uploadId: 'upload-1' }),
      stack: null,
    })

    expect(target?.uploadId).toBe('upload-1')
    expect(target?.versionId).toBeNull()
  })
})
