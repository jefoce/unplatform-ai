// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { UploadItem } from '@/core/schemas/upload-item'
import { useDeleteUpload } from '@/features/media-picker/uploads/use-delete-upload'

import {
  cancelOpenDialog,
  deferred,
  dialogButton,
  waitForDialogClosed,
} from './helpers/confirm-host'
import { upload } from './helpers/validation-fixtures'

const mocks = vi.hoisted(() => {
  return { deleteUpload: vi.fn(), toastSuccess: vi.fn(), toastError: vi.fn() }
})

vi.mock('@/lib/api/uploads', () => {
  return { deleteUpload: mocks.deleteUpload }
})

vi.mock('@/lib/api/editor', () => {
  return { fetchTimelineUses: vi.fn().mockResolvedValue({ projects: [], isComplete: true }) }
})

vi.mock('sonner', () => {
  return { toast: { success: mocks.toastSuccess, error: mocks.toastError } }
})

interface DeleteHarnessProps {
  item: UploadItem
  mutate: () => Promise<unknown>
  onDeleted: (id: string) => void
}

function DeleteHarness(props: DeleteHarnessProps) {
  const { item, mutate, onDeleted } = props
  const deletion = useDeleteUpload({ mutate, onDeleted })

  const handleClick = () => {
    deletion.handleDeleteRequest(item)
  }

  return (
    <button type="button" onClick={handleClick}>
      Delete upload
    </button>
  )
}

beforeEach(() => {
  mocks.deleteUpload.mockReset()
  mocks.toastSuccess.mockReset()
  mocks.toastError.mockReset()
})

afterEach(async () => {
  await cancelOpenDialog()
  cleanup()
})

describe('upload delete confirm', () => {
  it('uses the compact host dialog, busy button, mutate and upload deleted toast', async () => {
    const pending = deferred<void>()
    const mutate = vi.fn().mockResolvedValue(undefined)
    const onDeleted = vi.fn()

    mocks.deleteUpload.mockReturnValue(pending.promise)

    render(
      <DeleteHarness item={upload('upload-1', 'image')} mutate={mutate} onDeleted={onDeleted} />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Delete upload' }))

    const dialog = await screen.findByRole('dialog')

    expect(dialog.className).toContain('w-[min(360px,90vw)]')
    expect(within(dialog).getAllByText('Delete upload?')).not.toHaveLength(0)

    expect(
      within(dialog).getByText('Removes the app copy. Linked files keep the original on disk.'),
    ).not.toBeNull()

    fireEvent.click(dialogButton(dialog, 'Delete'))

    await waitFor(() => {
      expect(mocks.deleteUpload).toHaveBeenCalledWith('upload-1')
    })

    expect(dialogButton(dialog, 'Delete').getAttribute('aria-busy')).toBe('true')

    await act(async () => {
      pending.resolve()
    })

    await waitFor(() => {
      expect(mocks.toastSuccess).toHaveBeenCalledWith('Upload deleted')
    })

    expect(mutate).toHaveBeenCalledTimes(1)
    expect(onDeleted).toHaveBeenCalledWith('upload-1')
    await waitForDialogClosed()
  })

  it('keeps the dialog open and skips mutate when the delete fails', async () => {
    const mutate = vi.fn().mockResolvedValue(undefined)
    const onDeleted = vi.fn()

    mocks.deleteUpload.mockRejectedValue(new Error('File is open'))

    render(
      <DeleteHarness item={upload('upload-2', 'image')} mutate={mutate} onDeleted={onDeleted} />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Delete upload' }))

    const dialog = await screen.findByRole('dialog')

    fireEvent.click(dialogButton(dialog, 'Delete'))

    await waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledWith('File is open')
    })

    expect(screen.getByRole('dialog')).toBeDefined()
    expect(mutate).not.toHaveBeenCalled()
    expect(onDeleted).not.toHaveBeenCalled()
    expect(mocks.toastSuccess).not.toHaveBeenCalled()

    fireEvent.click(dialogButton(dialog, 'Cancel'))

    await waitForDialogClosed()
  })
})

describe('upload delete cancel', () => {
  it('closes without deleting when canceled', async () => {
    render(
      <DeleteHarness item={upload('upload-3', 'image')} mutate={vi.fn()} onDeleted={vi.fn()} />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Delete upload' }))

    const dialog = await screen.findByRole('dialog')

    fireEvent.click(dialogButton(dialog, 'Cancel'))

    await waitForDialogClosed()
    expect(mocks.deleteUpload).not.toHaveBeenCalled()
  })
})
