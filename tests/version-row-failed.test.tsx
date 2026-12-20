// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import type { EditTreeRow } from '@/core/edits/version-tree'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { EditStripRow } from '@/features/history/details/EditStripRow'

function failedRow(error: string | undefined): EditTreeRow {
  const version: EditVersion = {
    id: 'version-failed',
    parentId: 'parent-version',
    toolId: 'mask',
    file: 'edits/source/version-failed.png',
    width: 512,
    height: 512,
    hasAlpha: false,
    label: 'Mask edit',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'failed',
    error,
  }

  return {
    version,
    number: 4,
    fromNumber: 1,
    label: 'V4 · Mask edit',
    isChild: false,
  }
}

function renderRow(error: string | undefined): void {
  render(
    <EditStripRow
      row={failedRow(error)}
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

describe('failed version row tooltip', () => {
  it('names the error on the row', async () => {
    renderRow('The mask failed')

    const row = document.querySelector('[data-edit-version]')

    fireEvent.pointerMove(row as Element)

    expect((await screen.findByRole('tooltip')).textContent).toBe('The mask failed')
  })

  it('falls back to a plain failure sentence', async () => {
    renderRow(undefined)

    const row = document.querySelector('[data-edit-version]')

    fireEvent.pointerMove(row as Element)

    expect((await screen.findByRole('tooltip')).textContent).toBe('This version failed')
  })
})
