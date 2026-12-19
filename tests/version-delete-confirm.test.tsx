// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { deleteVersion, setCover } from '@/features/history/actions/edit-version-actions'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { getEditStack } from '@/lib/api/edits'

import { FAILED_ID, renderStrip, STACK } from './helpers/version-list-fixtures'

vi.mock('@/lib/api/edits')
vi.mock('@/features/history/actions/edit-version-actions')

beforeEach(() => {
  vi.mocked(getEditStack).mockResolvedValue(STACK)
  vi.mocked(setCover).mockResolvedValue(true)
  vi.mocked(deleteVersion).mockResolvedValue(true)
})

afterEach(() => {
  cleanup()
  useHistoryVersionStore.getState().clear()
  vi.clearAllMocks()
})

describe('version delete confirm', () => {
  it('asks before deleting a version with no children', async () => {
    renderStrip()

    fireEvent.click(await screen.findByRole('button', { name: 'Delete V5 · Failed run' }))

    expect(await screen.findByText('Delete version?')).toBeDefined()
    expect(deleteVersion).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    await waitFor(() => {
      expect(screen.queryByText('Delete version?')).toBeNull()
    })
  })

  it('asks again on the second delete in a row', async () => {
    renderStrip()

    fireEvent.click(await screen.findByRole('button', { name: 'Delete V5 · Failed run' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(deleteVersion).toHaveBeenCalledWith(
        expect.objectContaining({ versionId: FAILED_ID, hasChildren: false }),
      )
    })

    await waitFor(() => {
      expect(screen.queryByText('Delete version?')).toBeNull()
    })

    fireEvent.click(await screen.findByRole('button', { name: 'Delete V5 · Failed run' }))

    expect(await screen.findByText('Delete version?')).toBeDefined()
    expect(deleteVersion).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    await waitFor(() => {
      expect(screen.queryByText('Delete version?')).toBeNull()
    })
  })
})
