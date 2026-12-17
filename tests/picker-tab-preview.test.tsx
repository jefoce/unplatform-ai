// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { GridItem } from '@/core/feed/grid-item'
import { FolderFileTile } from '@/features/media-picker/folders/FolderFileTile'
import { GenerationTile } from '@/features/media-picker/picker/GenerationTile'
import { useMediaPickerStore } from '@/features/media-picker/picker/store'
import { UploadsGrid } from '@/features/media-picker/uploads/UploadsGrid'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { applyOpenRecordAtVersion } from '@/features/shared/open-record-at-version'
import { registerOpenRecordAtVersion } from '@/lib/open-record-at-version'

import { upload } from './helpers/validation-fixtures'

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const ITEM: GridItem = {
  id: 'output-1',
  recordId: 'record-1',
  recordKind: 'image',
  status: 'completed',
  createdAt: '2026-01-01T00:00:00.000Z',
  favorite: false,
  width: 1024,
  height: 1024,
  thumbSrc: '/api/thumbs/images/a.png',
  mediaSrc: '/api/media/images/a.png',
  previewRef: 'images/a.png',
  cover: null,
  versionCount: 0,
  hasAlpha: false,
  modelTitle: 'Fixture',
  prompt: 'a cat',
  costUsd: 0.01,
  canSelect: true,
}

let unregister = () => {}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)

  useMediaPickerStore.setState({ outputUploads: {}, versionIds: {} })
  unregister = registerOpenRecordAtVersion(applyOpenRecordAtVersion)
})

afterEach(() => {
  unregister()
  cleanup()
  vi.unstubAllGlobals()
  useHistoryVersionStore.getState().clear()
  useHistoryViewerStore.getState().close()
})

describe('picker tab previews', () => {
  it('shows a preview on an upload tile', () => {
    const item = upload('a', 'image')
    const disabledReason = vi.fn<(item: unknown) => string | undefined>()

    render(
      <UploadsGrid
        items={[item]}
        uploading={[]}
        isLoading={false}
        canChooseFiles={false}
        kinds={['image']}
        max={1}
        actions={{}}
        isSelected={() => {
          return false
        }}
        disabledReason={disabledReason}
        onUploaded={vi.fn()}
        onSelect={vi.fn()}
        onDelete={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Preview a.png' })).not.toBeNull()
  })

  it('shows a preview on a generation tile', () => {
    render(<GenerationTile item={ITEM} modeKind="toggle" output={{}} />)

    expect(screen.getByRole('button', { name: 'Preview Fixture generation' })).not.toBeNull()
  })

  it('opens the record at the version selected in the picker', () => {
    useMediaPickerStore.setState({ versionIds: { 'record-1': 'v3' } })

    render(<GenerationTile item={ITEM} modeKind="toggle" output={{}} />)
    screen.getByRole('button', { name: 'Preview Fixture generation' }).click()

    expect(useHistoryViewerStore.getState().selectedId).toBe('record-1')
    expect(useHistoryViewerStore.getState().selectedKind).toBe('image')

    expect(useHistoryVersionStore.getState().viewed).toEqual({
      recordId: 'record-1',
      versionId: 'v3',
    })
  })

  it('shows a preview on a folder file tile', () => {
    render(
      <FolderFileTile
        folderId="f1"
        file={{ name: 'cat.png', rel: 'pets/cat.png', kind: 'image', sizeBytes: 1, mtimeMs: 0 }}
        src="/api/media/folders/1/pets/cat.png"
        audioSrc="/api/media/folders/1/pets/cat.png"
        isBroken={false}
        isSelected={false}
        isBusy={false}
        onSelect={vi.fn()}
        onExpand={vi.fn()}
        onBroken={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Preview cat.png' })).not.toBeNull()
  })
})
