// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setCover } from '../src/features/history/actions/edit-version-actions'
import { useHistoryVersionStore } from '../src/features/shared/history-version-store'
import { getEditStack } from '../src/lib/api/edits'
import { required } from './helpers/required'
import {
  FOURTH_ID,
  renderStrip,
  ROOT_ID,
  SECOND_ID,
  STACK,
  THIRD_ID,
} from './helpers/version-list-fixtures'

const COPY_LABEL = 'Copy to clipboard'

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

function copyButtonOf(versionId: string): HTMLElement {
  const match = screen.getAllByRole('button', { name: COPY_LABEL }).find((button) => {
    return button.closest('[data-edit-version]')?.getAttribute('data-edit-version') === versionId
  })

  return required(match, `copy button for ${versionId}`)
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

    const copy = copyButtonOf(SECOND_ID)

    expect(copy.getAttribute('aria-label')).toBe(COPY_LABEL)
    expect(copy.className).toContain('group-hover/row:opacity-100')
    expect(copy.className).toContain('group-has-focus-visible/row:opacity-100')
    expect(copy.className).toContain('focus-visible:opacity-100')
    expect(copy.className).not.toContain('ring')

    expect(screen.getAllByRole('button', { name: COPY_LABEL })).toHaveLength(4)
  })

  it('copies the version without opening it or changing the cover', async () => {
    renderStrip()

    await screen.findByText('V2 · Upscale 4x')

    const copy = copyButtonOf(SECOND_ID)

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

  it('shows Copy to clipboard in the focus tooltip', async () => {
    renderStrip()

    await screen.findByText('V2 · Upscale 4x')

    const copy = copyButtonOf(SECOND_ID)

    fireEvent.focus(copy)

    expect((await screen.findByRole('tooltip')).textContent).toBe(COPY_LABEL)
  })

  it('keeps the version copy keys for every completed row', async () => {
    renderStrip()

    await screen.findByText('V3 · Remove background')

    const versions = screen.getAllByRole('button', { name: COPY_LABEL }).map((button) => {
      return button.closest('[data-edit-version]')?.getAttribute('data-edit-version')
    })

    expect(versions).toEqual([ROOT_ID, SECOND_ID, THIRD_ID, FOURTH_ID])
  })
})
