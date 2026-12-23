// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { confirmDeleteAction } from '@/features/history/actions/confirm-delete'
import { confirmRegenerateAction } from '@/features/history/actions/confirm-regenerate'
import { ApiError } from '@/lib/fetcher'

import { cancelOpenDialog, dialogButton, waitForDialogClosed } from './helpers/confirm-host'

const mocks = vi.hoisted(() => {
  return { toastSuccess: vi.fn(), toastError: vi.fn() }
})

vi.mock('sonner', () => {
  return { toast: { success: mocks.toastSuccess, error: mocks.toastError } }
})

beforeEach(() => {
  mocks.toastSuccess.mockReset()
  mocks.toastError.mockReset()
})

afterEach(async () => {
  await cancelOpenDialog()
  cleanup()
})

describe('confirmDeleteAction', () => {
  it('runs the action, toasts Deleted and calls onDeleted after closing', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    const onDeleted = vi.fn()

    const confirmation = confirmDeleteAction({
      label: 'Delete image',
      title: 'Delete image?',
      description: 'Delete this image?',
      onConfirm,
      onDeleted,
    })

    const dialog = await screen.findByRole('dialog')

    expect(within(dialog).getAllByText('Delete image?')).not.toHaveLength(0)
    expect(onConfirm).not.toHaveBeenCalled()

    fireEvent.click(dialogButton(dialog, 'Delete'))

    await expect(confirmation).resolves.toBeUndefined()
    await waitForDialogClosed()
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(mocks.toastSuccess).toHaveBeenCalledWith('Deleted')
    expect(onDeleted).toHaveBeenCalledTimes(1)
  })

  it('keeps the dialog open on a 409 with its message', async () => {
    const onConfirm = vi.fn().mockRejectedValue(
      new ApiError({
        status: 409,
        message: 'Still linked',
      }),
    )

    const onDeleted = vi.fn()

    const confirmation = confirmDeleteAction({
      label: 'Delete video',
      title: 'Delete video?',
      description: 'Delete this video?',
      onConfirm,
      onDeleted,
    })

    const dialog = await screen.findByRole('dialog')

    fireEvent.click(dialogButton(dialog, 'Delete'))

    await waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledWith('Still linked')
    })

    expect(screen.getByRole('dialog')).toBeDefined()
    expect(dialogButton(dialog, 'Delete').getAttribute('aria-busy')).toBeNull()
    expect(onDeleted).not.toHaveBeenCalled()
    expect(mocks.toastSuccess).not.toHaveBeenCalled()

    fireEvent.click(dialogButton(dialog, 'Cancel'))

    await expect(confirmation).resolves.toBeUndefined()
    await waitForDialogClosed()
  })
})

describe('confirmDeleteAction failures and regenerate', () => {
  it('routes other failures through toastError and keeps the dialog open', async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error('Network down'))

    const confirmation = confirmDeleteAction({
      label: 'Delete video',
      title: 'Delete video?',
      description: 'Delete this video?',
      onConfirm,
    })

    const dialog = await screen.findByRole('dialog')

    fireEvent.click(dialogButton(dialog, 'Delete'))

    await waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledWith('Network down')
    })

    expect(screen.getByRole('dialog')).toBeDefined()

    fireEvent.click(dialogButton(dialog, 'Cancel'))

    await expect(confirmation).resolves.toBeUndefined()
    await waitForDialogClosed()
  })

  it('uses regenerate labels without a success toast or danger tone', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined)

    const confirmation = confirmRegenerateAction({
      description: 'Regenerate this video for $1.00?',
      onConfirm,
    })

    const dialog = await screen.findByRole('dialog')

    expect(within(dialog).getAllByText('Regenerate?')).not.toHaveLength(0)
    expect(within(dialog).getByText('Regenerate this video for $1.00?')).not.toBeNull()

    const button = dialogButton(dialog, 'Regenerate')

    expect(button.className).not.toContain('text-danger')

    fireEvent.click(button)

    await expect(confirmation).resolves.toBeUndefined()
    await waitForDialogClosed()
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(mocks.toastSuccess).not.toHaveBeenCalled()
  })
})
