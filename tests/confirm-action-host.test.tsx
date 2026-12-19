// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { confirmAction } from '@/ui/confirm'

import {
  cancelOpenDialog,
  deferred,
  dialogButton,
  waitForDialogClosed,
} from './helpers/confirm-host'

afterEach(async () => {
  await cancelOpenDialog()
  cleanup()
})

describe('ConfirmDialog async host', () => {
  it('keeps the dialog open with a busy confirm button until the action succeeds', async () => {
    const pending = deferred<boolean>()
    let isResolved = false

    const confirmation = confirmAction({
      title: 'Delete?',
      message: 'Body',
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      onConfirm: () => {
        return pending.promise
      },
    })

    void confirmation.then(() => {
      isResolved = true
    })

    const dialog = await screen.findByRole('dialog')

    fireEvent.click(dialogButton(dialog, 'Delete'))

    await waitFor(() => {
      expect(dialogButton(dialog, 'Delete').getAttribute('aria-busy')).toBe('true')
    })

    expect(isResolved).toBe(false)

    await act(async () => {
      pending.resolve(true)
    })

    await expect(confirmation).resolves.toBe(true)
    await waitForDialogClosed()
  })

  it('stays open when the action returns false and resolves false on cancel', async () => {
    const confirmation = confirmAction({
      title: 'Delete?',
      message: 'Body',
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      onConfirm: () => {
        return Promise.resolve(false)
      },
    })

    const dialog = await screen.findByRole('dialog')

    fireEvent.click(dialogButton(dialog, 'Delete'))

    await waitFor(() => {
      expect(dialogButton(dialog, 'Delete').getAttribute('aria-busy')).toBeNull()
    })

    expect(screen.getByRole('dialog')).toBeDefined()

    fireEvent.click(dialogButton(dialog, 'Cancel'))

    await expect(confirmation).resolves.toBe(false)
    await waitForDialogClosed()
  })
})

describe('ConfirmDialog queue and layout', () => {
  it('ignores a stale action result after cancellation and another confirm opens', async () => {
    const pending = deferred<boolean>()

    const first = confirmAction({
      title: 'First?',
      message: 'First body',
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      onConfirm: () => {
        return pending.promise
      },
    })

    const firstDialog = await screen.findByRole('dialog')

    fireEvent.click(dialogButton(firstDialog, 'Delete'))

    await waitFor(() => {
      expect(dialogButton(firstDialog, 'Delete').getAttribute('aria-busy')).toBe('true')
    })

    fireEvent.click(dialogButton(firstDialog, 'Cancel'))

    await expect(first).resolves.toBe(false)
    await waitForDialogClosed()

    const second = confirmAction({
      title: 'Second?',
      message: 'Second body',
      confirmLabel: 'Yes',
      cancelLabel: 'Cancel',
    })

    const secondDialog = await screen.findByRole('dialog')

    expect(dialogButton(secondDialog, 'Yes')).toBeDefined()

    await act(async () => {
      pending.resolve(true)
    })

    expect(screen.getByRole('dialog')).toBeDefined()

    fireEvent.click(dialogButton(secondDialog, 'Yes'))

    await expect(second).resolves.toBe(true)
    await waitForDialogClosed()
  })

  it('uses compact width and tight spacing for compact confirms', async () => {
    const confirmation = confirmAction({
      title: 'Compact?',
      message: 'Compact body',
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      isCompact: true,
    })

    const dialog = await screen.findByRole('dialog')

    expect(dialog.className).toContain('w-[min(360px,90vw)]')
    expect(dialog.className).toContain('p-5')

    const message = within(dialog).getByText('Compact body')

    expect(message.className).toContain('mt-1')

    const actions = message.nextElementSibling

    expect(actions?.className).toContain('mt-4')

    fireEvent.click(dialogButton(dialog, 'Cancel'))

    await expect(confirmation).resolves.toBe(false)
    await waitForDialogClosed()
  })
})
