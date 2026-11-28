// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { RecordKind } from '../src/core/feed/grid-item'
import type { EditStack, EditVersion } from '../src/core/schemas/edit-stack'
import {
  deleteVersion,
  detachVersion,
  setCover,
} from '../src/features/history/actions/edit-version-actions'
import { EditStrip } from '../src/features/history/details/EditStrip'
import { useHistoryVersionStore } from '../src/features/shared/history-version-store'
import { getEditStack } from '../src/lib/api/edits'

vi.mock('../src/lib/api/edits')
vi.mock('../src/features/history/actions/edit-version-actions')

const ROOT_ID = '11111111-1111-4111-8111-111111111111'
const SECOND_ID = '22222222-2222-4222-8222-222222222222'
const THIRD_ID = '33333333-3333-4333-8333-333333333333'
const FOURTH_ID = '44444444-4444-4444-8444-444444444444'
const FAILED_ID = '55555555-5555-4555-8555-555555555555'

function version(params: {
  id: string
  parentId: string | null
  label: string
  status?: EditVersion['status']
  width?: number
  height?: number
  durationSec?: number
  epUsed?: string
}): EditVersion {
  const { id, parentId, label, status = 'completed', width = 64, height = 64, durationSec } = params
  const { epUsed } = params

  return {
    id,
    parentId,
    toolId: 'upscale',
    file: `edits/record-1/${id}.png`,
    width,
    height,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status,
    durationSec,
    epUsed,
  }
}

const STACK: EditStack = {
  recordId: 'record-1',
  coverId: THIRD_ID,
  versions: [
    version({ id: ROOT_ID, parentId: null, label: 'Original' }),
    version({
      id: SECOND_ID,
      parentId: ROOT_ID,
      label: 'Upscale 4x',
      width: 1360,
      height: 768,
      durationSec: 5,
      epUsed: 'coreml',
    }),
    version({ id: THIRD_ID, parentId: SECOND_ID, label: 'Remove background' }),
    version({ id: FOURTH_ID, parentId: THIRD_ID, label: 'Mask edit' }),
    version({ id: FAILED_ID, parentId: SECOND_ID, label: 'Failed run', status: 'failed' }),
  ],
}

function renderStrip(params: { hasEdits?: boolean; recordKind?: RecordKind } = {}) {
  const { hasEdits = true, recordKind = 'image' } = params

  return render(
    <SWRConfig
      value={{
        provider: () => {
          return new Map()
        },
      }}
    >
      <EditStrip recordId="record-1" recordKind={recordKind} hasEdits={hasEdits} />
    </SWRConfig>,
  )
}

beforeEach(() => {
  vi.mocked(getEditStack).mockResolvedValue(STACK)
  vi.mocked(setCover).mockResolvedValue(true)
  vi.mocked(deleteVersion).mockResolvedValue(true)
  vi.mocked(detachVersion).mockResolvedValue('new-record')
})

afterEach(() => {
  cleanup()
  useHistoryVersionStore.getState().clear()
  vi.clearAllMocks()
})

describe('edit version strip thumbs', () => {
  it('blurs the thumb of a mask version', async () => {
    renderStrip()

    await screen.findByText('V4 · Mask edit')

    const maskThumb = document.querySelector(
      `[data-edit-version="${FOURTH_ID}"] [data-version-thumb] img`,
    )

    const sharpThumb = document.querySelector(
      `[data-edit-version="${SECOND_ID}"] [data-version-thumb] img`,
    )

    expect(maskThumb?.getAttribute('src')).toContain('blur=1')
    expect(sharpThumb?.getAttribute('src')).not.toContain('blur=1')
  })
})

describe('edit version strip', () => {
  it('skips the stack request when the record has no edits', () => {
    renderStrip({ hasEdits: false })

    expect(getEditStack).not.toHaveBeenCalled()
  })

  it('renders labels, the flatten note and the cover marker', async () => {
    renderStrip()

    expect(await screen.findByText('V1 · Original')).toBeDefined()
    expect(screen.getByText('V3 · Remove background')).toBeDefined()
    expect(screen.getAllByText('from V2').length).toBe(2)
    expect(screen.getByText('from V3')).toBeDefined()
    expect(screen.getByText('Cover')).toBeDefined()
  })

  it('opens a version on click without changing the cover', async () => {
    renderStrip()

    fireEvent.click(await screen.findByRole('button', { name: 'View V2 · Upscale 4x' }))

    expect(useHistoryVersionStore.getState().viewed).toEqual({
      recordId: 'record-1',
      versionId: SECOND_ID,
    })

    expect(setCover).not.toHaveBeenCalled()

    expect(
      screen
        .getByText('V2 · Upscale 4x')
        .closest('[data-edit-version]')
        ?.getAttribute('data-edit-current'),
    ).toBe('true')

    expect(
      screen.getByText('Cover').closest('[data-edit-version]')?.getAttribute('data-edit-cover'),
    ).toBe('true')
  })

  it('opens a version on Enter without changing the cover', async () => {
    renderStrip()

    const open = await screen.findByRole('button', { name: 'View V1 · Original' })

    open.focus()
    fireEvent.keyDown(open, { key: 'Enter' })

    expect(useHistoryVersionStore.getState().viewed).toEqual({
      recordId: 'record-1',
      versionId: ROOT_ID,
    })

    expect(setCover).not.toHaveBeenCalled()
  })

  it('marks a failed version with the red dot', async () => {
    renderStrip()

    const failed = await screen.findByText('V5 · Failed run')

    expect(failed.closest('[data-edit-status]')?.getAttribute('data-edit-status')).toBe('failed')
  })

  it('sets another version as cover', async () => {
    renderStrip()

    fireEvent.click(await screen.findByRole('button', { name: 'Set V1 · Original as cover' }))

    await waitFor(() => {
      expect(setCover).toHaveBeenCalledWith({
        recordId: 'record-1',
        versionId: ROOT_ID,
        recordKind: 'image',
      })
    })
  })

  it('asks before deleting a version with children', async () => {
    renderStrip()

    fireEvent.click(await screen.findByRole('button', { name: 'Delete V2 · Upscale 4x' }))

    expect(await screen.findByText('Delete version?')).toBeDefined()
    expect(deleteVersion).not.toHaveBeenCalled()
  })

  it('saves a version as a new card', async () => {
    renderStrip()

    fireEvent.click(
      await screen.findByRole('button', { name: 'Save V3 · Remove background as a new card' }),
    )

    await waitFor(() => {
      expect(detachVersion).toHaveBeenCalledWith({
        recordId: 'record-1',
        versionId: THIRD_ID,
        recordKind: 'image',
      })
    })
  })
})

describe('edit version list height', () => {
  it('caps the version list at three rows and scrolls the rest', async () => {
    renderStrip()

    await screen.findByText('V1 · Original')

    const list = document.querySelector('[data-edit-strip] ul')

    expect(list?.className).toContain('max-h-28')
    expect(list?.className).toContain('overflow-y-auto')
  })
})

describe('edit version row preview', () => {
  it('puts resolution and duration on one line', async () => {
    renderStrip()

    const label = await screen.findByText('V2 · Upscale 4x')
    const meta = label.closest('[data-edit-version]')?.querySelector('[data-version-size]')

    expect(meta?.textContent?.replaceAll(/\s+/g, ' ').trim()).toBe('1360×768 · 5 s · CoreML')
  })

  it('previews a version on hover without selecting it', async () => {
    renderStrip()

    const open = await screen.findByRole('button', { name: 'View V3 · Remove background' })

    fireEvent.mouseEnter(open)

    expect(useHistoryVersionStore.getState().hovered).toEqual({
      recordId: 'record-1',
      versionId: THIRD_ID,
    })

    fireEvent.mouseLeave(open)

    const state = useHistoryVersionStore.getState()

    expect(state.viewed).toBeNull()
    expect(state.hovered).toBeNull()
    expect(setCover).not.toHaveBeenCalled()
  })

  it('keeps a video version mounted on hover', async () => {
    renderStrip({ recordKind: 'video' })

    const open = await screen.findByRole('button', { name: 'View V3 · Remove background' })

    fireEvent.mouseEnter(open)

    expect(useHistoryVersionStore.getState().hovered).toBeNull()
  })

  it('ignores hover previews for video records', async () => {
    renderStrip({ recordKind: 'video' })

    const open = await screen.findByRole('button', { name: 'View V3 · Remove background' })

    fireEvent.mouseEnter(open)

    expect(useHistoryVersionStore.getState().hovered).toBeNull()
  })

  it('keeps the clicked version selected after the pointer leaves', async () => {
    renderStrip()

    const open = await screen.findByRole('button', { name: 'View V3 · Remove background' })

    fireEvent.click(open)
    fireEvent.mouseLeave(open)

    expect(useHistoryVersionStore.getState().viewed).toEqual({
      recordId: 'record-1',
      versionId: THIRD_ID,
    })

    expect(useHistoryVersionStore.getState().hovered).toBeNull()
  })
})
