// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { GridItem } from '@/core/feed/grid-item'
import type { UploadItem } from '@/core/schemas/upload-item'
import { FrameSlot } from '@/features/generator/frames/FrameSlot'
import { replaceVideoReference } from '@/features/generator/references/replace-reference'
import { useGeneratorStore } from '@/features/generator/store/store'
import {
  openImageReplacePicker,
  openReferencePicker,
  replaceImageReference,
} from '@/features/image-generator/image-picker'
import { ImageReferenceItem } from '@/features/image-generator/ImageReferenceItem'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { GenerationTile } from '@/features/media-picker/picker/GenerationTile'
import { pickUpload } from '@/features/media-picker/picker/picker-run'
import {
  closeMediaPicker,
  openMediaPicker,
  useMediaPickerStore,
} from '@/features/media-picker/picker/store'
import { MediaPreviewModal } from '@/features/preview/MediaPreviewModal'
import { closePreview, type PreviewItem } from '@/features/preview/preview-store'
import { ViewerUseButton } from '@/features/viewers/ViewerUseButton'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'
import { required } from './helpers/required'
import { upload, uploadsOf } from './helpers/validation-fixtures'

const mocks = vi.hoisted(() => {
  return { createUpload: vi.fn(), error: vi.fn(), success: vi.fn() }
})

vi.mock('@/lib/api/images', () => {
  return { createImageOutputUpload: mocks.createUpload }
})

vi.mock('sonner', () => {
  return { toast: Object.assign(vi.fn(), { success: mocks.success, error: mocks.error }) }
})

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const GRID_ITEM: GridItem = {
  id: 'output-1',
  recordId: 'record-1',
  recordKind: 'image',
  status: 'completed',
  createdAt: '2026-01-01T00:00:00.000Z',
  favorite: false,
  width: 64,
  height: 64,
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

const LINKED: UploadItem = upload('linked-upload', 'image', {
  sourceRecordId: 'record-1',
  refVersionId: null,
  sourceOutputId: 'output-1',
})

function renderToolbar(item: PreviewItem) {
  return <ViewerUseButton target={{ kind: 'upload', upload: item }} />
}

/** The tile as the open picker shows it, plus the real preview with the Studio toolbar. */
function PickerTile() {
  const request = useMediaPickerStore((state) => {
    return state.request
  })

  return (
    <>
      {request !== null && (
        <GenerationTile item={GRID_ITEM} modeKind={request.mode.kind} output={request.output} />
      )}
      <MediaPreviewModal toolbar={renderToolbar} />
    </>
  )
}

function videoDraft() {
  const { references, frames } = useGeneratorStore.getState()

  return { references, frames }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)
  vi.stubGlobal('IntersectionObserver', Observer)
  vi.clearAllMocks()
  mocks.createUpload.mockResolvedValue(LINKED)

  useGeneratorStore.setState({
    tab: 'references',
    presetId: 'seedance-2.5',
    references: [],
    frames: { start: null, end: null },
    uploadsById: {},
  })

  useImageGeneratorStore.setState({
    presetId: SEEDREAM_5_FLASH.id,
    references: [],
    uploadsById: {},
    maskPrimaryImageId: null,
    maskDoc: null,
  })
})

afterEach(() => {
  cleanup()
  closeMediaPicker()
  closePreview()
  vi.unstubAllGlobals()
})

describe('generation preview in the picker', () => {
  it('selects through the picker with a real upload and never touches the video draft', async () => {
    const before = videoDraft()

    openReferencePicker()
    render(<PickerTile />)
    fireEvent.click(screen.getByRole('button', { name: 'Preview Fixture generation' }))

    expect(screen.queryByRole('button', { name: 'Reference' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Select' }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Deselect' })).toBeTruthy()
    })

    expect(useImageGeneratorStore.getState().references).toEqual([LINKED.id])
    expect(videoDraft()).toEqual(before)

    fireEvent.click(screen.getByRole('button', { name: 'Deselect' }))
    expect(useImageGeneratorStore.getState().references).toEqual([])
  })

  it('puts the linked upload into the frame slot that opened the picker', async () => {
    useGeneratorStore.setState({ tab: 'frames' })

    render(
      <>
        <FrameSlot slot="end" />
        <PickerTile />
      </>,
    )

    fireEvent.click(screen.getByRole('button', { name: /End frame/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Preview Fixture generation' }))
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))

    await waitFor(() => {
      expect(useGeneratorStore.getState().frames).toEqual({ start: null, end: LINKED.id })
    })

    expect(useMediaPickerStore.getState().request).toBeNull()
  })
})

describe('selected generation at the limit', () => {
  it('can be deselected with a click', () => {
    const others = Array.from({ length: 13 }, (_, index) => {
      return upload(`other-${index}`, 'image')
    })

    useImageGeneratorStore.setState({
      references: [
        LINKED.id,
        ...others.map((item) => {
          return item.id
        }),
      ],
      uploadsById: uploadsOf(LINKED, ...others),
    })

    openReferencePicker()
    render(<PickerTile />)

    const tile = screen.getByRole('button', { name: /Use Fixture generation/ })

    expect(tile.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(tile)

    expect(useImageGeneratorStore.getState().references).not.toContain(LINKED.id)
  })
})

describe('replace from the preview', () => {
  it('targets the reference shown after a move, not the one that was opened', () => {
    const [a, b, c] = [upload('a', 'image'), upload('b', 'image'), upload('c', 'image')]

    useImageGeneratorStore.setState({ references: ['a', 'b'], uploadsById: uploadsOf(a, b) })

    render(
      <>
        <ImageReferenceItem id="a" upload={a} />
        <MediaPreviewModal toolbar={renderToolbar} />
      </>,
    )

    fireEvent.click(screen.getByRole('button', { name: /^Preview a/ }))
    fireEvent.click(screen.getByRole('button', { name: /Next/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }))

    const mode = required(useMediaPickerStore.getState().request?.mode, 'picker mode')

    act(() => {
      if (mode.kind === 'pick') {
        pickUpload(mode, c)
      }
    })

    expect(useImageGeneratorStore.getState().references).toEqual(['a', 'c'])
    expect(useMediaPickerStore.getState().request).toBeNull()
  })
})

describe('replace with an attached reference', () => {
  const [a, b] = [upload('a', 'image'), upload('b', 'image')]

  it('keeps the image slots and the picker, and names the taken slot', () => {
    useImageGeneratorStore.setState({ references: ['a', 'b'], uploadsById: uploadsOf(a, b) })
    openImageReplacePicker('a')

    const mode = required(useMediaPickerStore.getState().request?.mode, 'picker mode')

    if (mode.kind === 'pick') {
      pickUpload(mode, b)
    }

    expect(useImageGeneratorStore.getState().references).toEqual(['a', 'b'])
    expect(mocks.error).toHaveBeenCalledWith('Already @Image 2')
    expect(useMediaPickerStore.getState().request).not.toBeNull()
  })

  it('keeps the video slots', () => {
    useGeneratorStore.setState({ references: ['a', 'b'], uploadsById: uploadsOf(a, b) })

    expect(replaceVideoReference('a', b)).toBe(false)
    expect(useGeneratorStore.getState().references).toEqual(['a', 'b'])
    expect(replaceVideoReference('a', a)).toBe(true)
    expect(useGeneratorStore.getState().references).toEqual(['a', 'b'])
  })

  it('guards both stores against a direct duplicate', () => {
    useImageGeneratorStore.setState({ references: ['a', 'b'], uploadsById: uploadsOf(a, b) })
    useImageGeneratorStore.getState().replaceReference('a', b)

    expect(useImageGeneratorStore.getState().references).toEqual(['a', 'b'])
    expect(replaceImageReference('a', a)).toBe(true)
  })
})

describe('late picks', () => {
  it('leaves a newer picker open and changes no frame', async () => {
    const link = Promise.withResolvers<UploadItem>()

    mocks.createUpload.mockReturnValue(link.promise)
    useGeneratorStore.setState({ tab: 'frames' })

    render(
      <>
        <FrameSlot slot="start" />
        <PickerTile />
      </>,
    )

    fireEvent.click(screen.getByRole('button', { name: /Start frame/ }))
    fireEvent.click(await screen.findByRole('button', { name: /Use Fixture generation/ }))

    act(() => {
      openMediaPicker({
        openerKey: 'another',
        kinds: ['image'],
        mode: { kind: 'pick', onPick: vi.fn() },
      })
    })

    await act(async () => {
      link.resolve(LINKED)
      await link.promise
    })

    expect(useGeneratorStore.getState().frames).toEqual({ start: null, end: null })
    expect(useMediaPickerStore.getState().request?.openerKey).toBe('another')
  })
})
