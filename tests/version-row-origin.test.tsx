// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import type { EditTreeRow } from '@/core/edits/version-tree'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { EditStripRow } from '@/features/history/details/EditStripRow'

function version(): EditVersion {
  return {
    id: 'version-from',
    parentId: 'parent-version',
    toolId: 'mask',
    file: 'edits/source/version-from.png',
    width: 512,
    height: 512,
    hasAlpha: false,
    label: 'Mask edit',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

function renderFromRow(): void {
  const row: EditTreeRow = {
    version: version(),
    number: 4,
    fromNumber: 1,
    label: 'V4 · Mask edit',
    isChild: false,
  }

  render(
    <EditStripRow
      row={row}
      isCover={false}
      isCurrent={false}
      recordKind="image"
      isCompact={false}
      onOpen={() => {}}
      onPreview={() => {}}
      onCopy={() => {}}
      onSetCover={() => {}}
      onDelete={() => {}}
    />,
  )
}

afterEach(() => {
  cleanup()
})

describe('version row origin', () => {
  it('shows a link icon and the source number instead of the word from', () => {
    renderFromRow()

    const from = document.querySelector('[data-version-from]')

    expect(from?.querySelector('svg')).not.toBeNull()
    expect(from?.textContent).toBe('V1')
  })

  it('keeps the view accessible name', () => {
    renderFromRow()

    expect(screen.getByRole('button', { name: 'View V4 · Mask edit' })).toBeDefined()
  })
})
