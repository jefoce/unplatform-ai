// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { FolderFile } from '@/core/api/folders'
import { FolderFileTile } from '@/features/media-picker/folders/FolderFileTile'
import { MediaTile } from '@/features/media-picker/tiles/MediaTile'

import { required } from './helpers/required'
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
  document.querySelector('[data-pointer-drag-ghost]')?.remove()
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
      folderId="f1"
      file={FILE}
      src="/thumb"
      audioSrc="/media/clip"
      isBroken={false}
      isSelected
      selectionNumber={1}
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

  it('pads the filename clear of the selection badge', () => {
    renderFolderTile()

    const name = screen.getByText('clip.png')

    expect(name.className).toContain('pl-8')
    expect(name.className).toContain('truncate')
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

  it('starts a pointer drag with a ghost', () => {
    renderFolderTile()

    const tile = required(document.querySelector<HTMLElement>('[data-picker-tile]'), 'drag tile')

    fireEvent.pointerDown(tile, { button: 0, pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 24, clientY: 24 })

    expect(document.querySelector('[data-pointer-drag-ghost]')).toBeTruthy()

    fireEvent.pointerUp(window, { pointerId: 1, clientX: 24, clientY: 24 })

    expect(document.querySelector('[data-pointer-drag-ghost]')).toBeNull()
  })

  it('hands a disabled reason to the focusable wrapper', () => {
    render(
      <FolderFileTile
        folderId="f1"
        file={FILE}
        src="/thumb"
        audioSrc="/media/clip"
        isBroken={false}
        isSelected={false}
        isBusy={false}
        disabledReason="This folder is read only"
        onSelect={vi.fn()}
        onExpand={vi.fn()}
        onBroken={vi.fn()}
      />,
    )

    const tile = screen.getByRole('button', { name: 'Select clip.png' })
    const trigger = required(tile.closest<HTMLElement>('span[tabindex="0"]'), 'reason trigger')
    const reasonId = required(trigger.getAttribute('aria-describedby'), 'reason id')

    expect(trigger.getAttribute('tabindex')).toBe('0')
    expect(tile.getAttribute('aria-describedby')).toBe(reasonId)
    expect(document.getElementById(reasonId)?.textContent).toBe('This folder is read only')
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
