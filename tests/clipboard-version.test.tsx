// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setCover } from '../src/features/history/actions/edit-version-actions'
import { useHistoryVersionStore } from '../src/features/shared/history-version-store'
import { getEditStack } from '../src/lib/api/edits'
import {
  FOURTH_ID,
  renderStrip,
  ROOT_ID,
  SECOND_ID,
  STACK,
  THIRD_ID,
} from './helpers/version-list-fixtures'

const copyMediaToClipboard = vi.hoisted(() => {
  return vi.fn()
})

const clipboardSupport = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('../src/lib/api/edits')
vi.mock('../src/features/history/actions/edit-version-actions')

vi.mock('../src/lib/clipboard', () => {
  return { copyMediaToClipboard }
})

vi.mock('../src/lib/platform/clipboard-support', () => {
  return { clipboardSupport }
})

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn() } }
})

const MAC_SUPPORT = {
  surface: 'desktop' as const,
  os: 'macos' as const,
  canCopyImage: true,
  canCopyFile: true,
}

beforeEach(() => {
  vi.mocked(getEditStack).mockResolvedValue(STACK)
  vi.mocked(setCover).mockResolvedValue(true)
  copyMediaToClipboard.mockReset()
  copyMediaToClipboard.mockResolvedValue(undefined)
  clipboardSupport.mockReset()
  clipboardSupport.mockReturnValue(MAC_SUPPORT)
})

afterEach(() => {
  cleanup()
  useHistoryVersionStore.getState().clear()
  vi.clearAllMocks()
})

describe('version thumbnail copy', () => {
  it('renders a hover and focus-visible copy button for completed versions only', async () => {
    renderStrip()

    await screen.findByText('V2 · Upscale 4x')

    const copy = screen.getByRole('button', { name: 'Copy V2' })

    expect(copy.className).toContain('group-hover/row:opacity-100')
    expect(copy.className).toContain('group-has-focus-visible/row:opacity-100')
    expect(copy.className).toContain('focus-visible:opacity-100')
    expect(copy.className).not.toContain('ring')

    expect(screen.getByRole('button', { name: 'Copy V1' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Copy V3' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Copy V4' })).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Copy V5' })).toBeNull()
  })

  it('copies the version without opening it or changing the cover', async () => {
    renderStrip()

    const copy = await screen.findByRole('button', { name: 'Copy V2' })

    fireEvent.click(copy)

    await waitFor(() => {
      expect(copyMediaToClipboard).toHaveBeenCalledTimes(1)
    })

    expect(copyMediaToClipboard).toHaveBeenCalledWith({
      kind: 'image',
      recordId: 'record-1',
      outputId: null,
      versionId: SECOND_ID,
      onDownload: expect.any(Function),
    })

    expect(useHistoryVersionStore.getState().viewed).toBeNull()
    expect(useHistoryVersionStore.getState().hovered).toBeNull()
    expect(setCover).not.toHaveBeenCalled()
  })

  it('keeps the version copy keys for every completed row', async () => {
    renderStrip()

    await screen.findByText('V3 · Remove background')

    expect(
      screen
        .getByRole('button', { name: 'Copy V1' })
        .closest('[data-edit-version]')
        ?.getAttribute('data-edit-version'),
    ).toBe(ROOT_ID)

    expect(
      screen
        .getByRole('button', { name: 'Copy V3' })
        .closest('[data-edit-version]')
        ?.getAttribute('data-edit-version'),
    ).toBe(THIRD_ID)

    expect(
      screen
        .getByRole('button', { name: 'Copy V4' })
        .closest('[data-edit-version]')
        ?.getAttribute('data-edit-version'),
    ).toBe(FOURTH_ID)
  })
})
