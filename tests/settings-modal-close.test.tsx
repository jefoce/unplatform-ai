// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useSettingsStore } from '@/features/settings/settings-store'
import { selectGlassLevel, useGlassStore } from '@/lib/glass-store'

import { required } from './helpers/required'
import { getModalMocks, renderSettings } from './helpers/settings-modal-harness'

const mocks = getModalMocks()

interface ClosePath {
  label: string
  close: (dialog: HTMLElement) => Promise<void> | void
}

const CLOSE_PATHS: ClosePath[] = [
  {
    label: 'header close button',
    close: () => {
      fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    },
  },
  {
    label: 'Cancel button',
    close: () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    },
  },
  {
    label: 'Escape',
    close: (dialog) => {
      fireEvent.keyDown(dialog, { key: 'Escape' })
    },
  },
  {
    label: 'overlay',
    close: async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0)
      })

      const overlay = required(document.querySelector('.bg-backdrop'), 'overlay')

      fireEvent.pointerDown(overlay, { button: 0, pointerType: 'mouse' })
      fireEvent.click(overlay, { button: 0 })
    },
  },
]

describe('settings modal close paths', () => {
  it.each(CLOSE_PATHS)('asks before discarding from $label when dirty', async (path) => {
    act(() => {
      useGlassStore.getState().setPreviewLevel('light')
    })

    renderSettings()

    await act(async () => {
      await path.close(required(screen.getByRole('dialog'), 'settings dialog'))
    })

    await waitFor(() => {
      expect(mocks.confirmAction).toHaveBeenCalledTimes(1)
    })

    expect(mocks.confirmAction).toHaveBeenCalledWith({
      title: 'Discard changes?',
      message: 'Your unsaved changes will be lost.',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep editing',
      tone: 'danger',
    })

    expect(useSettingsStore.getState().open).toBe(true)
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(selectGlassLevel(useGlassStore.getState())).toBe('light')
  })

  it.each(CLOSE_PATHS)('closes without asking from $label when clean', async (path) => {
    renderSettings()

    await act(async () => {
      await path.close(required(screen.getByRole('dialog'), 'settings dialog'))
    })

    await waitFor(() => {
      expect(useSettingsStore.getState().open).toBe(false)
    })

    expect(mocks.confirmAction).not.toHaveBeenCalled()
  })

  it('closes and reverts the preview after Discard', async () => {
    mocks.confirmAction.mockResolvedValue(true)

    act(() => {
      useGlassStore.getState().setPreviewLevel('light')
    })

    renderSettings()

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    await waitFor(() => {
      expect(useSettingsStore.getState().open).toBe(false)
    })

    expect(useGlassStore.getState().level).toBe('full')
    expect(useGlassStore.getState().previewLevel).toBeNull()
    expect(selectGlassLevel(useGlassStore.getState())).toBe('full')
    expect(mocks.saveEngineDevice).not.toHaveBeenCalled()
    expect(mocks.setAutoCheck).not.toHaveBeenCalled()
  })
})
