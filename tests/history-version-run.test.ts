import { describe, expect, it } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { viewedVersionOf } from '@/features/shared/history-version-store'

function version(params: {
  id: string
  toolId: string
  status?: EditVersion['status']
}): EditVersion {
  return {
    id: params.id,
    parentId: null,
    toolId: params.toolId,
    file: `edits/record-1/${params.id}.png`,
    width: 64,
    height: 64,
    hasAlpha: false,
    label: 'Upscale 2x',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: params.status ?? 'completed',
  }
}

function stack(versions: EditVersion[]): EditStack {
  return { recordId: 'record-1', coverId: versions[0]?.id ?? 'cover', versions }
}

describe('viewedVersionOf running run', () => {
  it('resolves a selected run id to the version the run wrote', () => {
    const edits = stack([
      version({ id: 'v1', toolId: 'root' }),
      version({ id: 'v2', toolId: 'run-one' }),
    ])

    const resolved = viewedVersionOf(edits, { recordId: 'record-1', versionId: 'run-one' })

    expect(resolved?.id).toBe('v2')
  })

  it('keeps the run selected while its version is not written yet', () => {
    const edits = stack([version({ id: 'v1', toolId: 'root' })])

    expect(viewedVersionOf(edits, { recordId: 'record-1', versionId: 'run-one' })).toBeNull()
  })

  it('does not resolve a pending version from the run id', () => {
    const edits = stack([
      version({ id: 'v1', toolId: 'root' }),
      version({ id: 'v2', toolId: 'run-one', status: 'pending' }),
    ])

    expect(viewedVersionOf(edits, { recordId: 'record-1', versionId: 'run-one' })).toBeNull()
  })
})
