// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { deleteVersion, setCover } from '../src/features/history/actions/edit-version-actions'
import { useHistoryVersionStore } from '../src/features/shared/history-version-store'
import { getEditStack } from '../src/lib/api/edits'
import { renderStrip, STACK } from './helpers/version-list-fixtures'

vi.mock('../src/lib/api/edits')
vi.mock('../src/features/history/actions/edit-version-actions')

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

describe('original version delete slot', () => {
  it('keeps the original version without a delete button', async () => {
    renderStrip()

    await screen.findByText('V1 · Original')

    expect(screen.queryByRole('button', { name: 'Delete V1 · Original' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Delete V2 · Upscale 4x' })).toBeDefined()
  })
})
