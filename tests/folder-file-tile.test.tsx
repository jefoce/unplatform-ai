// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { FolderFile } from '@/core/api/folders'
import { FolderFileTile } from '@/features/media-picker/folders/FolderFileTile'
import { MediaTile } from '@/features/media-picker/tiles/MediaTile'

import { upload } from './helpers/validation-fixtures'

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)
  vi.stubGlobal('IntersectionObserver', Observer)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const FILE: FolderFile = {
  name: 'clip.png',
  rel: 'clip.png',
  kind: 'image',
  sizeBytes: 1,
  mtimeMs: 1,
}

interface FolderTileParams {
  onSelect?: (rel: string) => void
  onExpand?: (file: FolderFile) => void
}

function renderFolderTile(params: FolderTileParams = {}) {
  return render(
    <FolderFileTile
      file={FILE}
      src="/thumb"
      audioSrc="/media/clip"
      isBroken={false}
      isSelected
      selectionNumber={1}
      isDisabled={false}
      isBusy={false}
      onSelect={params.onSelect ?? vi.fn()}
      onExpand={params.onExpand ?? vi.fn()}
      onBroken={vi.fn()}
    />,
  )
}

function renderUploadTile() {
  return render(
    <MediaTile
      item={upload('clip', 'image')}
      mediaRef="uploads/clip"
      selected
      selectionNumber={1}
      onSelect={vi.fn()}
      onPreview={vi.fn()}
    />,
  )
}

function tileOf(label: string): HTMLElement {
  const button = screen.getByRole('button', { name: label })
  const root = button.parentElement

  if (root === null) {
    throw new Error(`Missing tile root for ${label}`)
  }

  return root
}

describe('folder file tile', () => {
  it('shows the reference count badge and the preview control', () => {
    renderFolderTile()

    expect(within(tileOf('Select clip.png')).getByText('1')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Preview clip.png' })).toBeTruthy()
  })

  it('selects and previews from the same controls as an upload tile', () => {
    const onSelect = vi.fn<(rel: string) => void>()
    const onExpand = vi.fn<(file: FolderFile) => void>()

    renderFolderTile({ onSelect, onExpand })

    fireEvent.click(screen.getByRole('button', { name: 'Preview clip.png' }))
    fireEvent.click(screen.getByRole('button', { name: 'Select clip.png' }))

    expect(onExpand).toHaveBeenCalledWith(FILE)
    expect(onSelect).toHaveBeenCalledWith('clip.png')
  })

  it('uses the same control layers as an upload tile', () => {
    renderUploadTile()

    const uploadSelectClass = screen.getByRole('button', { name: 'clip.png' }).className
    const uploadPreviewClass = screen.getByRole('button', { name: 'Preview clip.png' }).className

    cleanup()
    renderFolderTile()

    const folderSelectClass = screen.getByRole('button', { name: 'Select clip.png' }).className
    const folderPreviewClass = screen.getByRole('button', { name: 'Preview clip.png' }).className

    expect(folderSelectClass).toBe(uploadSelectClass)
    expect(folderPreviewClass).toBe(uploadPreviewClass)
  })
})
