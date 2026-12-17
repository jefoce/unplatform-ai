// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { deleteVersion, setCover } from '../src/features/history/actions/edit-version-actions'
import { useMaskRunStore } from '../src/features/image-generator/mask-runs'
import { useHistoryVersionStore } from '../src/features/shared/history-version-store'
import { getEditStack } from '../src/lib/api/edits'
import { imageRecord } from './helpers/image-record'
import {
  FULL_OUTPUT_ID,
  renderStrip,
  ROOT_ID,
  STACK,
  STACK_WITH_OUTPUT,
} from './helpers/version-list-fixtures'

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
  useMaskRunStore.setState({ runs: [] })
  vi.clearAllMocks()
})

describe('mask full output child row', () => {
  it('shows it under the Mask edit with its own number and no toggle', async () => {
    vi.mocked(getEditStack).mockResolvedValue(STACK_WITH_OUTPUT)
    renderStrip()

    expect(await screen.findByText('V5 · Raw model output')).toBeDefined()

    const child = document.querySelector(`[data-edit-version="${FULL_OUTPUT_ID}"]`)

    expect(child?.getAttribute('data-edit-child')).toBe('true')
    expect(child?.textContent).toContain('V5')
    expect(child?.querySelector('[data-mask-version-edit]')).toBeNull()
    expect(screen.queryByText('Show raw model output')).toBeNull()
    expect(screen.getByText('V4 · Mask edit')).toBeDefined()
  })

  it('opens the Raw model output and sets it as cover', async () => {
    vi.mocked(getEditStack).mockResolvedValue(STACK_WITH_OUTPUT)
    renderStrip()

    fireEvent.click(await screen.findByRole('button', { name: 'View V5 · Raw model output' }))

    expect(useHistoryVersionStore.getState().viewed).toEqual({
      recordId: 'record-1',
      versionId: FULL_OUTPUT_ID,
    })

    fireEvent.click(screen.getByRole('button', { name: 'Set V5 · Raw model output as cover' }))

    await waitFor(() => {
      expect(setCover).toHaveBeenCalledWith({
        recordId: 'record-1',
        versionId: FULL_OUTPUT_ID,
        recordKind: 'image',
      })
    })
  })

  it('numbers a pending run after every version', async () => {
    vi.mocked(getEditStack).mockResolvedValue(STACK_WITH_OUTPUT)

    useMaskRunStore.getState().add({
      id: 'mask-run-1',
      attachedTo: { recordId: 'record-1', versionId: ROOT_ID },
      input: imageRecord().input,
      provider: 'openrouter',
      estimatedUsd: null,
      isFailed: false,
      error: null,
      graceNotBefore: null,
    })

    renderStrip()

    expect(await screen.findByText('from V7')).toBeDefined()
    expect(screen.queryByText('from V6')).toBeNull()
  })

  it('asks to delete only the Raw model output child', async () => {
    vi.mocked(getEditStack).mockResolvedValue(STACK_WITH_OUTPUT)
    renderStrip()

    fireEvent.click(await screen.findByRole('button', { name: 'Delete V5 · Raw model output' }))

    expect(await screen.findByText('This removes only the raw model output.')).toBeDefined()
    expect(deleteVersion).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(deleteVersion).toHaveBeenCalledWith(
        expect.objectContaining({ versionId: FULL_OUTPUT_ID, hasChildren: false }),
      )
    })
  })
})
