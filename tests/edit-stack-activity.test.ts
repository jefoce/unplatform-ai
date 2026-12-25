import { describe, expect, it } from 'vitest'

import { editStackSummary } from '../src/core/edits/stack-summary'
import type { EditStack, EditVersion } from '../src/core/schemas/edit-stack'

function version(id: string, createdAt: string): EditVersion {
  return {
    id,
    parentId: id === 'root' ? null : 'root',
    toolId: 'upscale',
    file: `edits/record-1/${id}.png`,
    width: 1024,
    height: 1024,
    hasAlpha: false,
    label: 'Upscale 4x',
    createdAt,
    status: 'completed',
  }
}

function stackWith(versions: EditVersion[]): EditStack {
  return { recordId: 'record-1', coverId: versions[0]?.id ?? '', versions }
}

describe('edit stack activity', () => {
  it('keeps the newest version time in the summary', () => {
    const summary = editStackSummary(
      stackWith([
        version('root', '2026-01-01T00:00:00.000Z'),
        version('edit', '2026-01-03T00:00:00.000Z'),
        version('older', '2026-01-02T00:00:00.000Z'),
      ]),
    )

    expect(summary.lastVersionAt).toBe('2026-01-03T00:00:00.000Z')
  })
})
