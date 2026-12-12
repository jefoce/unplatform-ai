// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { removeEditVersion } from '../src/core/edits/version-tree'
import { deleteVersion, setCover } from '../src/features/history/actions/edit-version-actions'
import {
  VERSION_STRIP_MIN_HEIGHT,
  VERSION_STRIP_ROW_HEIGHT,
} from '../src/features/history/details/version-strip'
import { useHistoryVersionStore } from '../src/features/shared/history-version-store'
import { getEditStack } from '../src/lib/api/edits'
import {
  EIGHT_STACK,
  FOURTH_ID,
  renderStrip,
  ROOT_ID,
  SECOND_ID,
  STACK,
  THIRD_ID,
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
  vi.clearAllMocks()
})

describe('edit version strip thumbs', () => {
  it('loads the real w=64 image for every version type, mask rows included', async () => {
    const thumbnailStack = {
      ...STACK,
      versions: STACK.versions.map((entry) => {
        if (entry.id === FOURTH_ID) {
          return { ...entry, hasAlpha: true }
        }

        return entry
      }),
    }

    vi.mocked(getEditStack).mockResolvedValue(thumbnailStack)
    renderStrip()

    await screen.findByText('V4 · Mask edit')

    // The blurred placeholder hid the actual mask result in every version row.
    for (const id of [ROOT_ID, SECOND_ID, THIRD_ID, FOURTH_ID]) {
      const thumb = document.querySelector(`[data-edit-version="${id}"] [data-version-thumb] img`)

      expect(thumb?.getAttribute('src')).toContain('w=64')
      expect(thumb?.getAttribute('src')).not.toContain('blur=1')
    }
  })
})

describe('edit version strip', () => {
  it('skips the stack request when the record has no edits', () => {
    renderStrip({ hasEdits: false })

    expect(getEditStack).not.toHaveBeenCalled()
  })

  it('renders a flat list with from text only for a branch', async () => {
    renderStrip()

    expect(await screen.findByText('V1 · Original')).toBeDefined()
    expect(screen.getByText('V3 · Remove background')).toBeDefined()
    expect(screen.getByText('from V2')).toBeDefined()
    expect(screen.queryByText('from V3')).toBeNull()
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

  it('does not offer saving a version as a new card', async () => {
    renderStrip()

    await screen.findByText('V1 · Original')

    expect(screen.queryByRole('button', { name: /as a new card/u })).toBeNull()
  })
})

describe('video version actions', () => {
  it('offers cover and delete on a video version', async () => {
    renderStrip({ recordKind: 'video' })

    fireEvent.click(await screen.findByRole('button', { name: 'Set V1 · Original as cover' }))

    await waitFor(() => {
      expect(setCover).toHaveBeenCalledWith({
        recordId: 'record-1',
        versionId: ROOT_ID,
        recordKind: 'video',
      })
    })

    expect(screen.getByRole('button', { name: 'Delete V2 · Upscale 4x' })).toBeDefined()
  })

  it('keeps both video version actions in the compact list row', async () => {
    renderStrip({ recordKind: 'video', isCompact: true })

    await screen.findByText('V1 · Original')

    expect(screen.getByRole('button', { name: 'Set V1 · Original as cover' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Delete V1 · Original' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Delete V2 · Upscale 4x' })).toBeDefined()
  })
})

describe('edit version list height', () => {
  it('shows all eight versions flat and fills the panel height', async () => {
    vi.mocked(getEditStack).mockResolvedValue(EIGHT_STACK)
    renderStrip()

    await screen.findByText('V1 · Original')

    for (const label of [
      'V1 · Original',
      'V2 · Step 2',
      'V3 · Step 3',
      'V4 · Step 4',
      'V5 · Step 5',
      'V6 · Step 6',
      'V7 · Step 7',
      'V8 · Step 8',
    ]) {
      expect(screen.getByText(label)).toBeDefined()
    }

    const list = document.querySelector('[data-edit-strip] ul') as HTMLElement

    expect(list.className).toContain('overflow-y-auto')
    expect(list.className).not.toContain('max-h')
    expect(list.style.minHeight).toBe(`${String(VERSION_STRIP_MIN_HEIGHT)}px`)
  })

  it('fades when the rows overflow the strip', async () => {
    vi.mocked(getEditStack).mockResolvedValue(EIGHT_STACK)
    renderStrip()

    await screen.findByText('V1 · Original')

    const list = screen.getByRole('list')

    Object.defineProperty(list, 'scrollHeight', { configurable: true, value: 320 })
    Object.defineProperty(list, 'clientHeight', { configurable: true, value: 76 })

    fireEvent.scroll(list)

    await waitFor(() => {
      expect(document.querySelector('[data-version-fade]')).not.toBeNull()
    })
  })

  it('shows no fade when the rows fit', async () => {
    vi.mocked(getEditStack).mockResolvedValue({
      ...STACK,
      coverId: ROOT_ID,
      versions: STACK.versions.slice(0, 2),
    })

    renderStrip()

    await screen.findByText('V1 · Original')

    const list = screen.getByRole('list')

    Object.defineProperty(list, 'scrollHeight', { configurable: true, value: 76 })
    Object.defineProperty(list, 'clientHeight', { configurable: true, value: 76 })

    fireEvent.scroll(list)

    expect(document.querySelector('[data-version-fade]')).toBeNull()
  })

  it('reserves two rows before the strip scrolls', () => {
    expect(VERSION_STRIP_MIN_HEIGHT).toBeGreaterThanOrEqual(2 * VERSION_STRIP_ROW_HEIGHT)
  })
})

describe('deleting the viewed version', () => {
  it('moves the stage to the cover before the stack refreshes', async () => {
    const nextCoverId = removeEditVersion(STACK, THIRD_ID)?.coverId

    expect(nextCoverId).not.toBe(THIRD_ID)

    renderStrip()

    fireEvent.click(await screen.findByRole('button', { name: 'View V3 · Remove background' }))

    expect(useHistoryVersionStore.getState().viewed?.versionId).toBe(THIRD_ID)

    fireEvent.click(await screen.findByRole('button', { name: 'Delete V3 · Remove background' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(useHistoryVersionStore.getState().viewed?.versionId).toBe(nextCoverId)
    })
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

    await waitFor(() => {
      expect(useHistoryVersionStore.getState().hovered).toBeNull()
    })

    expect(useHistoryVersionStore.getState().viewed).toBeNull()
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

    await waitFor(() => {
      expect(useHistoryVersionStore.getState().hovered).toBeNull()
    })
  })
})
