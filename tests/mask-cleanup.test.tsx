// @vitest-environment jsdom
/* eslint-disable max-lines, max-lines-per-function -- the cleanup table covers every mask action */
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MaskArea, MaskDoc } from '@/core/mask/areas'
import { maskTransportForPreset } from '@/core/mask/images'
import type { MaskRegion } from '@/core/mask/regions'
import type { UploadItem } from '@/core/schemas/upload-item'
import { deleteVersion } from '@/features/history/actions/edit-version-actions'
import { deleteImageItem, reuseImagePrompt } from '@/features/history/actions/image-actions'
import { clearImageDraft } from '@/features/image-generator/clear-image-draft'
import { maskRefIdsOf } from '@/features/image-generator/mask-doc'
import { chooseMaskPrimary } from '@/features/image-generator/mask-picker'
import { startMaskPrompt } from '@/features/image-generator/mask-prompt'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { useMaskApplyRequest } from '@/features/image-generator/use-mask-apply-request'
import { useMaskRefsStore } from '@/features/shared/mask-refs-store'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'
import { resetReuseSwaps } from '@/features/shared/reuse-swap'
import { useToolModeStore } from '@/features/shared/tool-mode-store'
import { setWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'
import { MaskEditMode } from '@/features/tools/mask/MaskEditMode'
import { closeViewers } from '@/features/viewers/close-viewers'
import type { ImageGridItem } from '@/lib/feed/output-items'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'
import { imageItemsOf } from './helpers/image-history'
import { imagePreset } from './helpers/image-presets'
import { required } from './helpers/required'
import { upload, uploadsOf } from './helpers/validation-fixtures'

const mocks = vi.hoisted(() => {
  return {
    confirmAction: vi.fn(),
    deleteMaskFiles: vi.fn(async () => {}),
    encodeMask: vi.fn(),
    fetchUploadsByIds: vi.fn(),
    loadMaskBytes: vi.fn(),
    removeEditVersion: vi.fn(async () => {}),
    refreshImages: vi.fn(async () => {}),
    deleteImageRecord: vi.fn(async () => {}),
    deleteImageOutput: vi.fn(async () => {}),
    saveMaskFiles: vi.fn(),
  }
})

vi.mock('@/lib/api/masks', () => {
  return {
    deleteMaskFiles: mocks.deleteMaskFiles,
    loadMaskFiles: vi.fn(),
    saveMaskFiles: mocks.saveMaskFiles,
  }
})

vi.mock('@/features/tools/mask/mask-encode', () => {
  return { encodeMask: mocks.encodeMask }
})

vi.mock('@/features/tools/mask/mask-raster', () => {
  return {
    CLEAN_UP_TINT: [168, 255, 62, 115],
    TINT: [255, 92, 92, 140],
    buildTintPixels: vi.fn(),
    loadMaskBytes: mocks.loadMaskBytes,
  }
})

vi.mock('@/features/tools/mask/MaskCanvas', () => {
  return {
    MaskCanvas: () => {
      return <div data-testid="mask-canvas" />
    },
  }
})

vi.mock('@/features/media-picker/picker/PickerBody', () => {
  return {
    PickerBody: () => {
      return null
    },
  }
})

vi.mock('@/features/tools/ToolDownloadSection', () => {
  return {
    ToolDownloadSection: () => {
      return null
    },
  }
})

vi.mock('@/ui/Tooltip', () => {
  return {
    Tooltip: (props: { children: ReactNode }) => {
      return props.children
    },
  }
})

vi.mock('@/lib/api/generations', () => {
  return { fetchUploadsByIds: mocks.fetchUploadsByIds }
})

vi.mock('@/lib/api/images', () => {
  return {
    createImageOutputUpload: vi.fn(),
    deleteImageOutput: mocks.deleteImageOutput,
    deleteImageRecord: mocks.deleteImageRecord,
  }
})

vi.mock('@/lib/api/edits', () => {
  return {
    detachEditVersion: vi.fn(),
    getEditStack: vi.fn(),
    removeEditVersion: mocks.removeEditVersion,
    setEditCover: vi.fn(),
  }
})

vi.mock('@/lib/image-feed-refresh', () => {
  return { refreshImages: mocks.refreshImages }
})

vi.mock('@/features/image-generator/media-actions', () => {
  return { applyImageOutputReference: vi.fn() }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirmAction }
})

vi.mock('sonner', () => {
  return { toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }) }
})

class ResizeObserverStub {
  observe(): void {}

  unobserve(): void {}

  disconnect(): void {}
}

vi.stubGlobal('ResizeObserver', ResizeObserverStub)

const PRIMARY_ID = 'primary'
const EXTRA_ID = 'extra'
const EXTRA2_ID = 'extra2'
const OLD_AREA_TEXT = 'old area text'

function uploadOf(
  id: string,
  sourceRecordId: string,
  refVersionId: string | null = null,
): UploadItem {
  return upload(id, 'image', { sourceRecordId, refVersionId })
}

function areaOf(id: string, maskFile: string, refId: string | null): MaskArea {
  return {
    id,
    shape: 'brush',
    rect: null,
    maskFile,
    refId,
    refVersionId: null,
    createdAt: new Date(0).toISOString(),
    prompt: id === 'area-1' ? OLD_AREA_TEXT : '',
  }
}

function fullMaskDoc(): MaskDoc {
  return {
    schemaVersion: 2,
    primaryImageId: PRIMARY_ID,
    primaryVersionId: null,
    areas: [areaOf('area-1', 'mask-1', EXTRA_ID), areaOf('area-2', 'mask-2', EXTRA2_ID)],
  }
}

function refItem(item: UploadItem) {
  return {
    id: item.id,
    label: `Image ${item.id}`,
    src: `/api/media/uploads/${item.id}`,
    upload: item,
  }
}

function maskModeOf(): { transport: 'guide'; feather: number; regions: MaskRegion[] } {
  return {
    transport: 'guide',
    feather: 3,
    regions: [
      { index: 1, maskId: 'mask-1', refIds: [EXTRA_ID] },
      { index: 2, maskId: 'mask-2', refIds: [EXTRA2_ID] },
    ],
  }
}

function seedMaskState() {
  const primary = uploadOf(PRIMARY_ID, 'record-1')
  const extra = uploadOf(EXTRA_ID, 'record-2')
  const extra2 = uploadOf(EXTRA2_ID, 'record-3')
  const doc = fullMaskDoc()
  const uploadsById = uploadsOf(primary, extra, extra2)
  const preset = imagePreset(SEEDREAM_5_FLASH.id)

  const prompt = startMaskPrompt({
    preset,
    doc,
    uploads: uploadsById,
    userText: 'the user text',
  })

  useImageGeneratorStore.setState({
    presetId: preset.id,
    prompt,
    references: [],
    maskPrimaryImageId: primary.id,
    maskSourceRecordId: 'record-1',
    maskDoc: doc,
    maskMode: maskModeOf(),
    masks: ['mask-1', 'mask-2'],
    maskSavedPrompt: 'the user text',
    uploadsById,
  })

  useMaskRegionsStore.setState({
    regions: [
      { index: 1, maskId: 'mask-1', refIds: [EXTRA_ID] },
      { index: 2, maskId: 'mask-2', refIds: [EXTRA2_ID] },
    ],
  })

  useMaskRefsStore.setState({ items: [refItem(extra), refItem(extra2)] })

  return { primary, extra, extra2, doc }
}

interface CleanState {
  maskPrimaryImageId: string | null
  maskSourceRecordId: string | null
  maskDoc: MaskDoc | null
  maskMode: unknown
  masks: string[]
  prompt: string
  uploadIds: string[]
  regionRefIds: string[][]
  refIds: string[]
  chipCount: number
  maskSavedPrompt: string | null
}

type CleanField = keyof CleanState

interface CleanExpectation extends Omit<CleanState, 'prompt' | 'maskSavedPrompt'> {
  prompt?: string
  promptContains?: string
  promptLacks?: string
  maskSavedPrompt?: string | null
  keeps?: CleanField[]
}

function readClean(): CleanState {
  const state = useImageGeneratorStore.getState()

  return {
    maskPrimaryImageId: state.maskPrimaryImageId ?? null,
    maskSourceRecordId: state.maskSourceRecordId ?? null,
    maskDoc: state.maskDoc ?? null,
    maskMode: state.maskMode,
    masks: state.masks,
    prompt: state.prompt,
    uploadIds: Object.keys(state.uploadsById).sort(),
    regionRefIds: useMaskRegionsStore.getState().regions.map((region) => {
      return region.refIds
    }),
    refIds: useMaskRefsStore.getState().items.map((item) => {
      return item.id
    }),
    chipCount: maskRefIdsOf(state.maskDoc ?? null).length,
    maskSavedPrompt: state.maskSavedPrompt,
  }
}

function expectKeeps(fields: CleanField[], expected?: Partial<CleanState>) {
  const current = readClean()

  for (const field of fields) {
    expect(current[field]).toEqual(expected?.[field] ?? seedSnapshot.values[field])
  }
}

function expectClean(patch: CleanExpectation) {
  const state = useImageGeneratorStore.getState()

  expect(state.maskPrimaryImageId).toBe(patch.maskPrimaryImageId)
  expect(state.maskSourceRecordId).toBe(patch.maskSourceRecordId)
  expect(state.maskDoc).toEqual(patch.maskDoc)
  expect(state.maskMode).toEqual(patch.maskMode)
  expect(state.masks).toEqual(patch.masks)
  expect(Object.keys(state.uploadsById).sort()).toEqual([...patch.uploadIds].sort())

  expect(
    useMaskRegionsStore.getState().regions.map((region) => {
      return region.refIds
    }),
  ).toEqual(patch.regionRefIds)

  expect(
    useMaskRefsStore.getState().items.map((item) => {
      return item.id
    }),
  ).toEqual(patch.refIds)

  expect(maskRefIdsOf(state.maskDoc).length).toBe(patch.chipCount)

  if ('prompt' in patch) {
    expect(state.prompt).toBe(patch.prompt)
  }

  if (patch.promptContains !== undefined) {
    expect(state.prompt).toContain(patch.promptContains)
  }

  if (patch.promptLacks !== undefined) {
    expect(state.prompt).not.toContain(patch.promptLacks)
  }

  if ('maskSavedPrompt' in patch) {
    expect(state.maskSavedPrompt).toBe(patch.maskSavedPrompt)
  }

  for (const field of patch.keeps ?? []) {
    const value = readClean()[field]

    if (field === 'prompt' && patch.prompt === undefined && patch.promptContains !== undefined) {
      expect(String(value)).toContain(patch.promptContains)
      continue
    }

    expect(value).toEqual(patch[field])
  }
}

const CLEAN_FIELDS: CleanField[] = [
  'maskPrimaryImageId',
  'maskSourceRecordId',
  'maskDoc',
  'maskMode',
  'masks',
  'prompt',
  'uploadIds',
  'regionRefIds',
  'refIds',
  'chipCount',
  'maskSavedPrompt',
]

function expectUntouched(overrides: Partial<CleanExpectation> = {}) {
  const { doc } = seedSnapshot

  expectClean({
    maskPrimaryImageId: PRIMARY_ID,
    maskSourceRecordId: 'record-1',
    maskDoc: doc,
    maskMode: maskModeOf(),
    masks: ['mask-1', 'mask-2'],
    prompt: seedSnapshot.prompt,
    uploadIds: [PRIMARY_ID, EXTRA_ID, EXTRA2_ID].sort(),
    regionRefIds: [[EXTRA_ID], [EXTRA2_ID]],
    refIds: [EXTRA_ID, EXTRA2_ID],
    chipCount: 2,
    maskSavedPrompt: 'the user text',
    keeps: CLEAN_FIELDS.filter((field) => {
      return !(field in overrides)
    }),
    ...overrides,
  })
}

let seedSnapshot: { doc: MaskDoc; prompt: string; values: CleanState }

function editorRequest(uploadId: string) {
  return {
    recordId: null,
    versionId: null,
    uploadId,
    src: `/api/media/uploads/${uploadId}`,
    width: 100,
    height: 100,
    hasAlpha: false,
  }
}

function editorRefOf(id: string, recordId: string) {
  return refItem(uploadOf(id, recordId))
}

function storedRefIds(): string[] {
  return useMaskRefsStore.getState().items.map((item) => {
    return item.id
  })
}

function seededEditorRequest() {
  return {
    ...editorRequest('upload-a'),
    maskRefs: ['mask-ref-1', 'mask-ref-2'],
    maskAreas: fullMaskDoc().areas,
    refs: [editorRefOf(EXTRA_ID, 'record-2'), editorRefOf(EXTRA2_ID, 'record-3')],
  }
}

function openSeededEditor() {
  useMaskEditorStore.setState({ request: seededEditorRequest(), sessionId: 1 })
  useMaskRefsStore.setState({ items: [] })

  renderHook(() => {
    useMaskApplyRequest()
  })

  render(<MaskEditMode />)
}

async function applyEditor() {
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Apply' })).not.toHaveProperty('disabled', true)
  })

  fireEvent.click(screen.getByRole('button', { name: 'Apply' }))

  await waitFor(() => {
    expect(mocks.saveMaskFiles).toHaveBeenCalled()
  })
}

function imageBase(overrides: Partial<ImageGridItem> = {}): ImageGridItem {
  const base = required(imageItemsOf(['reuse-output'])[0], 'image item')

  return { ...base, ...overrides }
}

beforeEach(() => {
  mocks.confirmAction.mockReset()
  mocks.confirmAction.mockResolvedValue(true)
  mocks.fetchUploadsByIds.mockReset()
  mocks.fetchUploadsByIds.mockResolvedValue([])
  mocks.deleteMaskFiles.mockReset()
  mocks.encodeMask.mockReset()
  mocks.encodeMask.mockResolvedValue('data:image/png;base64,mask')
  mocks.loadMaskBytes.mockReset()

  mocks.loadMaskBytes.mockImplementation(async (params: { width: number; height: number }) => {
    return new Uint8Array(params.width * params.height).fill(255)
  })

  mocks.saveMaskFiles.mockReset()
  mocks.removeEditVersion.mockReset()
  mocks.refreshImages.mockReset()
  mocks.deleteImageRecord.mockReset()
  mocks.deleteImageOutput.mockReset()
  resetReuseSwaps()
  useMaskEditorStore.setState({ request: null, sessionId: 0 })
  useToolModeStore.getState().exit()
  const seeded = seedMaskState()
  const state = useImageGeneratorStore.getState()

  seedSnapshot = {
    doc: seeded.doc,
    prompt: state.prompt,
    values: {
      maskPrimaryImageId: PRIMARY_ID,
      maskSourceRecordId: 'record-1',
      maskDoc: seeded.doc,
      maskMode: maskModeOf(),
      masks: ['mask-1', 'mask-2'],
      prompt: state.prompt,
      uploadIds: [PRIMARY_ID, EXTRA_ID, EXTRA2_ID].sort(),
      regionRefIds: [[EXTRA_ID], [EXTRA2_ID]],
      refIds: [EXTRA_ID, EXTRA2_ID],
      chipCount: 2,
      maskSavedPrompt: 'the user text',
    },
  }
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('mask cleanup table', () => {
  it('Clear in the bar', () => {
    vi.useFakeTimers()

    clearImageDraft()
    vi.clearAllTimers()

    expectClean({
      maskPrimaryImageId: null,
      maskSourceRecordId: null,
      maskDoc: null,
      maskMode: undefined,
      masks: [],
      prompt: '',
      uploadIds: [],
      regionRefIds: [[]],
      refIds: [],
      chipCount: 0,
      maskSavedPrompt: null,
      keeps: [],
    })
  })

  it('Replace source', async () => {
    const next = uploadOf('next', 'record-next')

    await chooseMaskPrimary(next)

    expectClean({
      maskPrimaryImageId: 'next',
      maskSourceRecordId: 'record-next',
      maskDoc: {
        schemaVersion: 2,
        primaryImageId: 'next',
        primaryVersionId: null,
        areas: [],
      },
      maskMode: undefined,
      masks: [],
      promptContains: 'the user text',
      promptLacks: OLD_AREA_TEXT,
      uploadIds: ['next'],
      regionRefIds: [[]],
      refIds: [],
      chipCount: 0,
      maskSavedPrompt: 'the user text',
      keeps: ['prompt', 'maskSavedPrompt'],
    })
  })

  it('Remove image', () => {
    useImageGeneratorStore.getState().clearMask()

    expectClean({
      maskPrimaryImageId: null,
      maskSourceRecordId: null,
      maskDoc: null,
      maskMode: undefined,
      masks: [],
      prompt: 'the user text',
      uploadIds: [],
      regionRefIds: [[]],
      refIds: [],
      chipCount: 0,
      maskSavedPrompt: null,
      keeps: ['prompt'],
    })
  })

  it('Remove area', async () => {
    mocks.saveMaskFiles.mockResolvedValue(['mask-2'])
    openSeededEditor()

    await screen.findByRole('button', { name: 'Delete layer 2' })
    // The key handler learns the active layer in an effect, which can run after the button shows.
    await act(async () => {})
    fireEvent.keyDown(window, { key: 'Delete' })

    await waitFor(() => {
      expect(storedRefIds()).toEqual([EXTRA2_ID])
    })

    await applyEditor()

    const state = useImageGeneratorStore.getState()

    expect(
      state.maskDoc?.areas.map((area) => {
        return area.maskFile
      }),
    ).toEqual(['mask-2'])

    expect(state.prompt).not.toContain(OLD_AREA_TEXT)
    expect(state.uploadsById[EXTRA_ID]).toBeUndefined()

    expect(
      useMaskRegionsStore.getState().regions.map((region) => {
        return region.refIds
      }),
    ).toEqual([[EXTRA2_ID]])

    expect(maskRefIdsOf(state.maskDoc).length).toBe(1)
    expectKeeps(['maskPrimaryImageId', 'maskSourceRecordId'])
  })

  it('Remove reference', async () => {
    mocks.saveMaskFiles.mockResolvedValue(['mask-1', 'mask-2'])
    openSeededEditor()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove reference from layer 1' }))

    await waitFor(() => {
      expect(storedRefIds()).toEqual([EXTRA2_ID])
    })

    await applyEditor()

    const state = useImageGeneratorStore.getState()

    const area = state.maskDoc?.areas.find((entry) => {
      return entry.maskFile === 'mask-1'
    })

    expect(area?.refId).toBeNull()
    expect(state.uploadsById[EXTRA_ID]).toBeUndefined()
    expect(useMaskRegionsStore.getState().regions[0]?.refIds).toEqual([])
    expect(maskRefIdsOf(state.maskDoc)).toEqual([EXTRA2_ID])
    expectKeeps(['maskPrimaryImageId', 'maskSourceRecordId'])
  })

  it('Delete layer', async () => {
    mocks.saveMaskFiles.mockResolvedValue(['mask-1'])
    openSeededEditor()
    fireEvent.click(await screen.findByRole('button', { name: 'Delete layer 2' }))

    await waitFor(() => {
      expect(storedRefIds()).toEqual([EXTRA_ID])
    })

    await applyEditor()

    const state = useImageGeneratorStore.getState()

    expect(
      state.maskDoc?.areas.map((area) => {
        return area.maskFile
      }),
    ).toEqual(['mask-1'])

    expect(state.uploadsById[EXTRA2_ID]).toBeUndefined()

    expect(
      useMaskRegionsStore.getState().regions.map((region) => {
        return region.refIds
      }),
    ).toEqual([[EXTRA_ID]])

    expect(maskRefIdsOf(state.maskDoc).length).toBe(1)
    expectKeeps(['maskPrimaryImageId', 'maskSourceRecordId'])
  })

  it('Cancel editor', async () => {
    const request = editorRequest('upload-a')

    useMaskEditorStore.setState({ request, sessionId: 1 })
    useMaskRefsStore.setState({ items: [refItem(uploadOf(EXTRA_ID, 'record-2'))] })
    render(<MaskEditMode />)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    await waitFor(() => {
      expect(useMaskEditorStore.getState().request).toBeNull()
    })

    expect(useMaskRefsStore.getState().items).toEqual([])
    expectUntouched({ refIds: [] })
  })

  it('Escape', async () => {
    const request = editorRequest('upload-a')

    useMaskEditorStore.setState({ request, sessionId: 1 })
    useMaskRefsStore.setState({ items: [refItem(uploadOf(EXTRA_ID, 'record-2'))] })
    render(<MaskEditMode />)
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' })

    await waitFor(() => {
      expect(useMaskEditorStore.getState().request).toBeNull()
    })

    expect(useMaskRefsStore.getState().items).toEqual([])
    expectUntouched({ refIds: [] })
  })

  it('Switch tab', () => {
    setWorkspaceTab('video')

    expectUntouched()
  })

  it('Switch model or tool', () => {
    const target = imagePreset('gpt-image-2.6-sunburst')

    useImageGeneratorStore.setState({
      maskMode: { ...maskModeOf(), transport: 'api' },
    })

    useImageGeneratorStore.getState().setPreset(target.id)

    const state = useImageGeneratorStore.getState()

    expect(state.presetId).toBe(target.id)
    expect(state.maskPrimaryImageId).toBe(PRIMARY_ID)
    expect(state.maskDoc).toEqual(seedSnapshot.doc)
    expect(state.maskMode?.transport).toBe(maskTransportForPreset(target, 2))
    expect(state.maskSourceRecordId).toBe('record-1')

    expect(
      useMaskRegionsStore.getState().regions.map((region) => {
        return region.refIds
      }),
    ).toEqual([[EXTRA_ID], [EXTRA2_ID]])

    expect(
      useMaskRefsStore.getState().items.map((item) => {
        return item.id
      }),
    ).toEqual([EXTRA_ID, EXTRA2_ID])

    expect(Object.keys(state.uploadsById).sort()).toEqual([PRIMARY_ID, EXTRA_ID, EXTRA2_ID].sort())
    expect(maskRefIdsOf(state.maskDoc).length).toBe(2)

    useToolModeStore.getState().enter('clean_up')
    expect(useImageGeneratorStore.getState().maskDoc).toEqual(seedSnapshot.doc)
    useToolModeStore.getState().exit()
    expect(useImageGeneratorStore.getState().maskDoc).toEqual(seedSnapshot.doc)
    expectKeeps(['maskPrimaryImageId', 'maskSourceRecordId', 'maskDoc'])
  })

  it('Reuse', async () => {
    const base = imageBase()
    const reused = fullMaskDoc()

    useImageGeneratorStore.setState({
      uploadsById: {
        ...useImageGeneratorStore.getState().uploadsById,
        stale: uploadOf('stale', 'old-record'),
      },
    })

    useMaskRegionsStore.setState({
      regions: [
        { index: 1, maskId: 'mask-1', refIds: [EXTRA2_ID] },
        { index: 2, maskId: 'mask-2', refIds: [EXTRA_ID] },
      ],
    })

    mocks.fetchUploadsByIds.mockResolvedValue([
      uploadOf(PRIMARY_ID, 'reused-record'),
      uploadOf(EXTRA_ID, 'reused-ref-record'),
      uploadOf(EXTRA2_ID, 'reused-ref-record-2'),
    ])

    await reuseImagePrompt({
      ...base,
      source: {
        ...base.source,
        input: {
          ...base.source.input,
          prompt: 'reused prompt',
          references: [],
          maskPrimaryImageId: PRIMARY_ID,
          maskDoc: reused,
          maskMode: maskModeOf(),
          masks: ['mask-1', 'mask-2'],
        },
      },
    })

    const state = useImageGeneratorStore.getState()

    expect(state.maskPrimaryImageId).toBe(PRIMARY_ID)
    expect(state.maskSourceRecordId).toBe(base.recordId)
    expect(state.maskDoc).toEqual(reused)
    expect(state.prompt).not.toContain(OLD_AREA_TEXT)
    expect(Object.keys(state.uploadsById).sort()).toEqual([PRIMARY_ID, EXTRA_ID, EXTRA2_ID].sort())
    expect(state.uploadsById[PRIMARY_ID]?.sourceRecordId).toBe('reused-record')

    expect(
      useMaskRegionsStore.getState().regions.map((region) => {
        return region.refIds
      }),
    ).toEqual([[EXTRA_ID], [EXTRA2_ID]])

    expect(useMaskRefsStore.getState().items).toEqual([])
    expect(maskRefIdsOf(state.maskDoc).length).toBe(2)

    expectKeeps(['maskPrimaryImageId', 'maskSourceRecordId', 'maskDoc'], {
      maskPrimaryImageId: PRIMARY_ID,
      maskSourceRecordId: base.recordId,
      maskDoc: reused,
    })
  })

  it('Delete record', async () => {
    const base = imageBase({ recordId: 'record-1', output: null })

    await deleteImageItem(base)

    expectClean({
      maskPrimaryImageId: null,
      maskSourceRecordId: null,
      maskDoc: null,
      maskMode: undefined,
      masks: [],
      prompt: 'the user text',
      uploadIds: [],
      regionRefIds: [[]],
      refIds: [],
      chipCount: 0,
      maskSavedPrompt: null,
      keeps: ['prompt'],
    })
  })

  it('Delete version', async () => {
    const primary = uploadOf(PRIMARY_ID, 'record-v', 'version-v')
    const extra = uploadOf(EXTRA_ID, 'record-r')
    const extra2 = uploadOf(EXTRA2_ID, 'record-r2')

    useImageGeneratorStore.setState({
      maskSourceRecordId: 'record-v',
      uploadsById: uploadsOf(primary, extra, extra2),
      maskDoc: { ...fullMaskDoc(), primaryVersionId: 'version-v' },
    })

    await deleteVersion({
      recordId: 'record-v',
      versionId: 'version-v',
      hasChildren: false,
      recordKind: 'image',
    })

    expectClean({
      maskPrimaryImageId: null,
      maskSourceRecordId: null,
      maskDoc: null,
      maskMode: undefined,
      masks: [],
      prompt: 'the user text',
      uploadIds: [],
      regionRefIds: [[]],
      refIds: [],
      chipCount: 0,
      maskSavedPrompt: null,
      keeps: ['prompt'],
    })
  })

  it('Close viewer', () => {
    closeViewers()

    expectUntouched()
  })

  it('Use mask from another record', async () => {
    useMaskEditorStore.setState({ request: null, sessionId: 0 })
    useMaskEditorStore.getState().open(editorRequest('upload-a'))
    const firstSession = useMaskEditorStore.getState().sessionId

    useMaskEditorStore.getState().open(editorRequest('upload-b'))

    expect(useMaskEditorStore.getState().sessionId).toBe(firstSession + 1)

    const other = uploadOf('other', 'record-other')

    await chooseMaskPrimary(other)

    expectClean({
      maskPrimaryImageId: 'other',
      maskSourceRecordId: 'record-other',
      maskDoc: {
        schemaVersion: 2,
        primaryImageId: 'other',
        primaryVersionId: null,
        areas: [],
      },
      maskMode: undefined,
      masks: [],
      promptContains: 'the user text',
      promptLacks: OLD_AREA_TEXT,
      uploadIds: ['other'],
      regionRefIds: [[]],
      refIds: [],
      chipCount: 0,
      maskSavedPrompt: 'the user text',
      keeps: ['prompt', 'maskSavedPrompt'],
    })
  })
})
