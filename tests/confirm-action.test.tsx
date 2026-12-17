// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { confirmAction } from '@/ui/confirm'

afterEach(() => {
  cleanup()
})

interface AskParams {
  title?: string
  message?: string
  confirmLabel?: string
  cancelLabel?: string
}

function ask(params: AskParams = {}): Promise<boolean> {
  let confirmation: Promise<boolean> | null = null

  act(() => {
    confirmation = confirmAction({
      title: params.title ?? 'Delete?',
      message: params.message,
      confirmLabel: params.confirmLabel ?? 'Delete',
      cancelLabel: params.cancelLabel ?? 'Cancel',
    })
  })

  return confirmation ?? Promise.resolve(false)
}

describe('confirmAction', () => {
  it('resolves true when the confirm label is picked', async () => {
    const confirmation = ask()

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    })

    await expect(confirmation).resolves.toBe(true)
  })

  it('puts focus on Cancel and resolves false on Escape', async () => {
    const confirmation = ask()

    const cancel = screen.getByRole('button', { name: 'Cancel' })

    expect(document.activeElement).toBe(cancel)

    act(() => {
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    })

    await expect(confirmation).resolves.toBe(false)
  })

  it('resolves false when Cancel is picked', async () => {
    const confirmation = ask()

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    })

    await expect(confirmation).resolves.toBe(false)
  })
})
