// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import { setRuntimeVideoPresets } from '@/core/presets'
import type { VideoPreset } from '@/core/presets/video/types'
import { WAN_30 } from '@/core/presets/video/wan/wan-3.0'
import type { UploadItem } from '@/core/schemas/upload-item'
import { useVideoToolModeStore } from '@/features/generator/panel/video-tool-mode-store'
import { useGeneratorStore } from '@/features/generator/store/store'
import { addReferenceToActiveBar } from '@/features/image-generator/add-reference-to-active-bar'
import { useImageToolModeStore } from '@/features/image-generator/image-tool-mode-store'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'
import { item } from './helpers/history'
import { imageItem } from './helpers/image-details-fixture'
import { upload } from './helpers/validation-fixtures'

const mocks = vi.hoisted(() => {
  return {
    tab: vi.fn(() => {
      return 'video'
    }),
    confirm: vi.fn(async () => {
      return true
    }),
    createUpload: vi.fn(),
    linkGenerationFile: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirm }
})

vi.mock('@/features/shared/use-workspace-tab', () => {
  return {
    currentWorkspaceTab: mocks.tab,
    setWorkspaceTab: vi.fn(),
  }
})

vi.mock('@/lib/api/images', () => {
  return { createImageOutputUpload: mocks.createUpload }
})

vi.mock('@/lib/api/uploads', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()

  return { ...actual, linkGenerationFile: mocks.linkGenerationFile }
})

vi.mock('sonner', () => {
  return { toast: { success: mocks.success, error: mocks.error } }
})

const PRIMARY = 'primary-upload'
const MASK_REF = 'mask-ref-upload'
const REFERENCE = 'added-upload'

function maskDoc(): MaskDoc {
  return {
    schemaVersion: 2,
    primaryImageId: PRIMARY,
    primaryVersionId: null,
    areas: [
      {
        id: 'area-0',
        shape: 'brush',
        rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
        maskFile: 'mask-0',
        refId: MASK_REF,
        refVersionId: null,
        createdAt: new Date(0).toISOString(),
      },
    ],
  }
}

function linkedUpload(id: string, kind: 'image' | 'video'): UploadItem {
  return upload(id, kind)
}

function resetStores() {
  useImageToolModeStore.getState().exit()
  useVideoToolModeStore.getState().exit()
  useHistoryVersionStore.getState().clear()
  setRuntimeVideoPresets([])

  useImageGeneratorStore.setState({
    presetId: SEEDREAM_5_FLASH.id,
    references: [],
    uploadsById: {},
    maskPrimaryImageId: null,
    maskSourceRecordId: null,
    maskDoc: null,
    masks: [],
    maskSavedPrompt: '',
    prompt: '',
  })

  useGeneratorStore.setState({
    presetId: WAN_30.id,
    references: [],
    uploadsById: {},
    tab: 'references',
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tab.mockReturnValue('video')
  mocks.confirm.mockResolvedValue(true)
  resetStores()
})

describe('addReferenceToActiveBar tool mode', () => {
  it('sets the video tool input at the selected version and replaces it', async () => {
    mocks.tab.mockReturnValue('video')
    useVideoToolModeStore.getState().enter('upscale')
    useHistoryVersionStore.getState().openVersion({ recordId: 'second', versionId: 'v3' })

    expect(await addReferenceToActiveBar(item('first'))).toBe('added')

    expect(useVideoToolModeStore.getState().input).toEqual({
      source: { recordKind: 'video', recordId: 'first' },
      title: 'Saved video',
      mediaKind: 'video',
      recordId: 'first',
      versionId: null,
    })

    expect(await addReferenceToActiveBar(item('second'))).toBe('added')

    expect(useVideoToolModeStore.getState().input).toEqual({
      source: { recordKind: 'video', recordId: 'second' },
      title: 'Saved video',
      mediaKind: 'video',
      recordId: 'second',
      versionId: 'v3',
    })
  })

  it('sets the image tool input at the selected output', async () => {
    mocks.tab.mockReturnValue('image')
    useImageToolModeStore.getState().enter('upscale')
    const image = imageItem()

    expect(await addReferenceToActiveBar(image)).toBe('added')

    expect(useImageToolModeStore.getState().input).toEqual({
      source: { recordKind: 'image', recordId: image.recordId, outputId: image.id },
      title: 'Saved image',
      mediaKind: 'image',
      recordId: image.recordId,
      versionId: null,
    })
  })

  it('rejects a video for an image tool', async () => {
    mocks.tab.mockReturnValue('image')
    useImageToolModeStore.getState().enter('upscale')

    expect(await addReferenceToActiveBar(item('video'))).toBe('blocked')
    expect(useImageToolModeStore.getState().input).toBeNull()
    expect(mocks.error).toHaveBeenCalledWith('This tool takes images')
  })

  it('rejects an image for a video tool', async () => {
    mocks.tab.mockReturnValue('video')
    useVideoToolModeStore.getState().enter('upscale')

    expect(await addReferenceToActiveBar(imageItem())).toBe('blocked')
    expect(useVideoToolModeStore.getState().input).toBeNull()
    expect(mocks.error).toHaveBeenCalledWith('This tool takes videos')
  })
})

describe('addReferenceToActiveBar model mode', () => {
  it('adds a video as a reference at the selected version', async () => {
    mocks.tab.mockReturnValue('video')
    mocks.linkGenerationFile.mockResolvedValue(linkedUpload('linked-video', 'video'))
    useHistoryVersionStore.getState().openVersion({ recordId: 'record-1', versionId: 'v3' })

    expect(await addReferenceToActiveBar(item('record-1'))).toBe('added')

    expect(mocks.linkGenerationFile).toHaveBeenCalledWith({
      generationId: 'record-1',
      versionId: 'v3',
    })

    expect(useGeneratorStore.getState().references).toEqual(['linked-video'])
    expect(mocks.success).toHaveBeenCalledWith('Added as reference')
    expect(useVideoToolModeStore.getState().input).toBeNull()
  })

  it('rejects a video when the model takes no video references', async () => {
    mocks.tab.mockReturnValue('video')

    const noVideo: VideoPreset = {
      ...WAN_30,
      id: 'test-no-video-refs',
      references: { ...WAN_30.references, video: 0 },
    }

    setRuntimeVideoPresets([noVideo])
    useGeneratorStore.setState({ presetId: noVideo.id })

    expect(await addReferenceToActiveBar(item('record-1'))).toBe('blocked')

    expect(mocks.error).toHaveBeenCalledWith('This model does not take video references')
    expect(mocks.linkGenerationFile).not.toHaveBeenCalled()
  })

  it('stops at the video reference limit without linking', async () => {
    mocks.tab.mockReturnValue('video')
    const ids = ['r1', 'r2', 'r3', 'r4', 'r5']

    useGeneratorStore.setState({
      references: ids,
      uploadsById: Object.fromEntries(
        ids.map((id) => {
          return [id, linkedUpload(id, 'video')]
        }),
      ),
    })

    expect(await addReferenceToActiveBar(item('record-1'))).toBe('blocked')

    expect(mocks.error).toHaveBeenCalledWith('This model takes up to 5 references.')
    expect(mocks.linkGenerationFile).not.toHaveBeenCalled()
  })

  it('adds an image output as a reference with no mask or tool', async () => {
    mocks.tab.mockReturnValue('image')
    mocks.createUpload.mockResolvedValue(linkedUpload(REFERENCE, 'image'))

    expect(await addReferenceToActiveBar(imageItem())).toBe('added')
    expect(useImageGeneratorStore.getState().references).toEqual([REFERENCE])
    expect(useImageToolModeStore.getState().input).toBeNull()
  })

  it('asks before replacing a mask with an image reference', async () => {
    mocks.tab.mockReturnValue('image')
    mocks.createUpload.mockResolvedValue(linkedUpload(REFERENCE, 'image'))

    useImageGeneratorStore.setState({
      uploadsById: {
        [PRIMARY]: linkedUpload(PRIMARY, 'image'),
        [MASK_REF]: linkedUpload(MASK_REF, 'image'),
      },
      maskPrimaryImageId: PRIMARY,
      maskDoc: maskDoc(),
      masks: ['data:image/png;base64,AA=='],
    })

    expect(await addReferenceToActiveBar(imageItem())).toBe('added')
    expect(mocks.confirm).toHaveBeenCalledTimes(1)
    expect(useImageGeneratorStore.getState().maskPrimaryImageId).toBeNull()
    expect(useImageGeneratorStore.getState().references).toEqual([REFERENCE])
  })
})
