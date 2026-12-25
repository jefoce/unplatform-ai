// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { WAN_30 } from '@/core/presets/video/wan/wan-3.0'
import type { UploadItem } from '@/core/schemas/upload-item'
import { mediaUse } from '@/features/generator/media-rules'
import { useGeneratorStore } from '@/features/generator/store/store'
import { addReferenceToActiveBar } from '@/features/image-generator/add-reference-to-active-bar'
import { useImageGeneratorStore } from '@/features/image-generator/store'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'
import { item, record } from './helpers/history'
import { imageItem } from './helpers/image-details-fixture'
import { upload } from './helpers/validation-fixtures'

const mocks = vi.hoisted(() => {
  return {
    tab: vi.fn(),
    createUpload: vi.fn(),
    linkGenerationFile: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  }
})

vi.mock('@/features/shared/use-workspace-tab', () => {
  return { currentWorkspaceTab: mocks.tab, setWorkspaceTab: vi.fn() }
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

const REFERENCE = 'added-upload'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tab.mockReturnValue('video')

  useImageGeneratorStore.setState({
    presetId: SEEDREAM_5_FLASH.id,
    references: [],
    uploadsById: {},
    maskPrimaryImageId: null,
    maskDoc: null,
  })

  useGeneratorStore.setState({
    presetId: WAN_30.id,
    references: [],
    uploadsById: {},
    tab: 'references',
  })
})

describe('addReferenceToActiveBar with an attached item', () => {
  const attached: UploadItem = {
    ...upload('linked-video', 'video'),
    sourceRecordId: 'record-1',
    refVersionId: null,
  }

  it('names the slot of an attached video and links nothing, also at the limit', async () => {
    const ids = ['r1', 'r2', 'r3', 'r4']

    useGeneratorStore.setState({
      references: ['linked-video', ...ids],
      uploadsById: {
        'linked-video': attached,
        ...Object.fromEntries(
          ids.map((id) => {
            return [id, upload(id, 'video')]
          }),
        ),
      },
    })

    expect(await addReferenceToActiveBar(item('record-1'))).toBe('already-attached')
    expect(mocks.error).toHaveBeenCalledWith('Already @Video 1')
    expect(mocks.success).not.toHaveBeenCalled()
    expect(mocks.linkGenerationFile).not.toHaveBeenCalled()
  })

  it('reports a link that resolves to an attached upload and keeps the tab', async () => {
    mocks.linkGenerationFile.mockResolvedValue(attached)

    useGeneratorStore.setState({
      references: ['linked-video'],
      uploadsById: { 'linked-video': upload('linked-video', 'video') },
    })

    expect(await addReferenceToActiveBar(item('record-1'))).toBe('already-attached')
    expect(useGeneratorStore.getState().references).toEqual(['linked-video'])
    expect(mocks.success).not.toHaveBeenCalled()
  })

  it('adds an image to the workspace of the click, not the one open later', async () => {
    const link = Promise.withResolvers<UploadItem>()

    mocks.tab.mockReturnValue('image')
    mocks.createUpload.mockReturnValue(link.promise)

    const adding = addReferenceToActiveBar(imageItem())

    mocks.tab.mockReturnValue('video')
    link.resolve(upload(REFERENCE, 'image'))

    expect(await adding).toBe('added')
    expect(useImageGeneratorStore.getState().references).toEqual([REFERENCE])
    expect(useGeneratorStore.getState().references).toEqual([])
  })
})

describe('Use button for an attached video', () => {
  it('names the slot instead of the limit', () => {
    const target = { kind: 'record' as const, record: record('record-1') }

    const state = {
      tab: 'references' as const,
      presetId: WAN_30.id,
      frames: { start: null, end: null },
      references: ['linked-video'],
      uploadsById: {
        'linked-video': { ...upload('linked-video', 'video'), sourceRecordId: 'record-1' },
      },
    }

    expect(mediaUse(target, state)).toEqual({
      label: 'Reference',
      isDisabled: true,
      reason: 'Already @Video 1',
    })

    expect(mediaUse({ ...target, versionId: 'v2' }, state).isDisabled).toBe(false)
  })
})
