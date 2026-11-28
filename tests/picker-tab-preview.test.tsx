// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { GridItem } from '@/core/feed/grid-item'
import { FolderFileTile } from '@/features/media-picker/folders/FolderFileTile'
import { GenerationTile } from '@/features/media-picker/picker/GenerationTile'
import { useMediaPickerStore } from '@/features/media-picker/picker/store'
import { UploadsGrid } from '@/features/media-picker/uploads/UploadsGrid'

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

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)

  useMediaPickerStore.setState({ outputUploads: {} })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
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

  it('shows a preview on a folder file tile', () => {
    render(
      <FolderFileTile
        folderId="f1"
        file={{ name: 'cat.png', rel: 'pets/cat.png', kind: 'image', sizeBytes: 1, mtimeMs: 0 }}
        src="/api/media/folders/1/pets/cat.png"
        audioSrc="/api/media/folders/1/pets/cat.png"
        isBroken={false}
        isSelected={false}
        isDisabled={false}
        isBusy={false}
        onSelect={vi.fn()}
        onExpand={vi.fn()}
        onBroken={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Preview cat.png' })).not.toBeNull()
  })
})
