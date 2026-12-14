import { describe, expect, it } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { MaskEditorRequest } from '@/features/tools/mask/mask-editor-store'
import { resolveTarget } from '@/features/tools/mask/use-mask-target'

function version(params: {
  id: string
  label: string
  toolId?: string
  status?: EditVersion['status']
  hidden?: boolean
}): EditVersion {
  const { id, label, toolId = 'upscale', status, hidden: isHidden } = params

  return {
    id,
    parentId: null,
    toolId,
    file: `${id}.png`,
    width: 240,
    height: 160,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: status ?? 'completed',
    hidden: isHidden,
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
    version({ id: 'v3', label: 'Mask edit', toolId: 'tool-run-1' }),
  ],
}

const HIDDEN_STACK: EditStack = {
  recordId: 'record-1',
  coverId: 'v3',
  versions: [
    version({ id: 'v1', label: 'Original' }),
    version({ id: 'v2', label: 'Full model output', hidden: true }),
    version({ id: 'v3', label: 'Mask edit', toolId: 'tool-run-1' }),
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

  it('does not open a shared tool id that misses the cover', () => {
    const target = resolveTarget({ request: request({ versionId: 'upscale' }), stack: STACK })

    expect(target?.label).toBe('saved output')
  })

  it('reads the saved output when the stack has not loaded', () => {
    const target = resolveTarget({ request: request({ versionId: null }), stack: null })

    expect(target?.versionId).toBeNull()
    expect(target?.label).toBe('saved output')
  })

  it('numbers a selected version from the visible versions only', () => {
    const target = resolveTarget({ request: request({ versionId: 'v3' }), stack: HIDDEN_STACK })

    expect(target?.label).toBe('V2 · Mask edit')
  })

  it('numbers the cover from the visible versions only', () => {
    const target = resolveTarget({
      request: request({ versionId: 'tool-run-1' }),
      stack: HIDDEN_STACK,
    })

    expect(target?.versionId).toBe('v3')
    expect(target?.label).toBe('V2 · Mask edit')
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
