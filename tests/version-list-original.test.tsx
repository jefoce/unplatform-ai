// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { deleteVersion, setCover } from '../src/features/history/actions/edit-version-actions'
import { useHistoryVersionStore } from '../src/features/shared/history-version-store'
import { getEditStack } from '../src/lib/api/edits'
import { renderStrip, STACK } from './helpers/version-list-fixtures'

vi.mock('../src/lib/api/edits')
vi.mock('../src/features/history/actions/edit-version-actions')

class FakeClipboardItem {}

beforeEach(() => {
  vi.mocked(getEditStack).mockResolvedValue(STACK)
  vi.mocked(setCover).mockResolvedValue(true)
  vi.mocked(deleteVersion).mockResolvedValue(true)

  vi.stubGlobal('ClipboardItem', FakeClipboardItem)

  vi.stubGlobal('navigator', {
    userAgent: 'Chrome',
    clipboard: { write: vi.fn(async () => {}) },
  })
})

afterEach(() => {
  cleanup()
  useHistoryVersionStore.getState().clear()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('original version delete slot', () => {
  it('keeps the original version without a delete button', async () => {
    renderStrip()

    await screen.findByText('V1 · Original')

    expect(screen.queryByRole('button', { name: 'Delete V1 · Original' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Delete V2 · Upscale 4x' })).toBeDefined()
  })

  it('keeps an empty delete slot just before the cover action', async () => {
    renderStrip()

    const cover = await screen.findByRole('button', { name: 'Set V1 · Original as cover' })
    const row = cover.closest('[data-edit-version]')

    expect(row?.querySelectorAll('button')).toHaveLength(3)
    expect(cover.previousElementSibling?.getAttribute('aria-hidden')).toBe('true')
    expect(row?.lastElementChild).toBe(cover)
  })

  it('puts the cover action last, after delete', async () => {
    renderStrip()

    const cover = await screen.findByRole('button', { name: 'Set V2 · Upscale 4x as cover' })
    const remove = screen.getByRole('button', { name: 'Delete V2 · Upscale 4x' })
    const row = remove.closest('[data-edit-version]')
    const buttons = row === null ? [] : [...row.querySelectorAll('button')]

    expect(buttons.at(-1)).toBe(cover)
    expect(remove.compareDocumentPosition(cover) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
