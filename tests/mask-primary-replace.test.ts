import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as MaskAreas from '@/core/mask/areas'
import type { MaskDoc } from '@/core/mask/areas'
import type { UploadItem } from '@/core/schemas/upload-item'
import { chooseMaskPrimary } from '@/features/image-generator/mask-picker'
import { useImageGeneratorStore } from '@/features/image-generator/store'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'

const mocks = vi.hoisted(() => {
  return {
    confirm: vi.fn(() => {
      return Promise.resolve(true)
    }),
    deleteMaskFiles: vi.fn(async () => {}),
  }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirm }
})

vi.mock('@/lib/api/masks', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()

  return { ...actual, deleteMaskFiles: mocks.deleteMaskFiles }
})

vi.mock('@/core/mask/areas', async (importOriginal) => {
  const actual = await importOriginal<typeof MaskAreas>()

  return {
    ...actual,
    migrateMaskDraft: (value: unknown) => {
      return value as MaskDoc | null
    },
    maskAreaNumber: () => {
      return 1
    },
    maskRefUsages: () => {
      return []
    },
  }
})

vi.mock('@/core/mask/prompt', () => {
  return {
    areaBodiesOf: () => {
      return new Map()
    },
    areaPromptLine: () => {
      return ''
    },
    buildMaskPrompt: ({ userText }: { userText: string }) => {
      return { prompt: `built:${userText}`, areaLines: [] }
    },
  }
})

function upload(id: string): UploadItem {
  return {
    id,
    source: 'file',
    kind: 'image',
    mime: 'image/png',
    ext: 'png',
    originalName: `${id}.png`,
    sizeBytes: 1,
    createdAt: new Date(0).toISOString(),
  }
}

function currentDoc(): MaskDoc {
  return {
    schemaVersion: 2,
    primaryImageId: 'old',
    primaryVersionId: null,
    areas: [
      {
        id: 'area-1',
        shape: 'brush',
        rect: null,
        maskFile: 'mask-one',
        refId: 'extra',
        refVersionId: null,
        createdAt: new Date(0).toISOString(),
      },
    ],
  }
}

beforeEach(() => {
  mocks.confirm.mockClear()
  mocks.deleteMaskFiles.mockClear()

  useImageGeneratorStore.setState({
    presetId: SEEDREAM_5_FLASH.id,
    prompt: 'built:with areas',
    references: [],
    maskPrimaryImageId: 'old',
    maskDoc: currentDoc(),
    maskSavedPrompt: 'the user text',
    masks: ['data:image/png;base64,AAAA'],
    uploadsById: {},
  })
})

describe('mask primary replace', () => {
  it('asks before replacing the mask image', async () => {
    await chooseMaskPrimary(upload('next'))

    expect(mocks.confirm).toHaveBeenCalledWith({
      title: 'Replace the current mask?',
      message: 'Its areas, references and prompt will be cleared.',
      confirmLabel: 'Replace',
      cancelLabel: 'Cancel',
      tone: 'danger',
    })
  })

  it('clears the doc, refs and prompt then starts from the saved user text', async () => {
    const isChosen = await chooseMaskPrimary(upload('next'))

    const state = useImageGeneratorStore.getState()

    expect(isChosen).toBe(true)
    expect(state.maskPrimaryImageId).toBe('next')
    expect(state.maskDoc?.primaryImageId).toBe('next')
    expect(state.maskDoc?.areas).toEqual([])
    expect(state.prompt).toBe('built:the user text')
  })

  it('keeps the current mask when the replace is declined', async () => {
    mocks.confirm.mockResolvedValueOnce(false)

    const isChosen = await chooseMaskPrimary(upload('next'))

    expect(isChosen).toBe(false)
    expect(useImageGeneratorStore.getState().maskPrimaryImageId).toBe('old')
  })

  it('discards the replaced doc brush files', async () => {
    await chooseMaskPrimary(upload('next'))

    expect(mocks.deleteMaskFiles).toHaveBeenCalledWith(['mask-one'])
  })
})

describe('mask primary version identity', () => {
  it('retargets a newer upload from the same record without asking', async () => {
    useImageGeneratorStore.setState({ maskSourceRecordId: 'record-1' })

    const isChosen = await chooseMaskPrimary(
      {
        ...upload('next'),
        sourceRecordId: 'record-1',
        refVersionId: 'version-2',
      },
      'record-1',
    )

    const state = useImageGeneratorStore.getState()

    expect(isChosen).toBe(true)
    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(state.maskPrimaryImageId).toBe('next')
    expect(state.maskSourceRecordId).toBe('record-1')
    expect(state.maskDoc?.primaryImageId).toBe('next')
    expect(state.maskDoc?.primaryVersionId).toBe('version-2')
    expect(state.maskDoc?.areas).toHaveLength(1)
    expect(state.masks).toEqual(['data:image/png;base64,AAAA'])
    expect(state.prompt).toBe('built:with areas')
    expect(mocks.deleteMaskFiles).not.toHaveBeenCalled()
  })

  it('retargets another upload from the same version without asking', async () => {
    useImageGeneratorStore.setState({
      maskSourceRecordId: 'record-1',
      maskDoc: { ...currentDoc(), primaryVersionId: 'version-2' },
    })

    const isChosen = await chooseMaskPrimary(
      {
        ...upload('next'),
        sourceRecordId: 'record-1',
        refVersionId: 'version-2',
      },
      'record-1',
    )

    const state = useImageGeneratorStore.getState()

    expect(isChosen).toBe(true)
    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(state.maskPrimaryImageId).toBe('next')
    expect(state.maskDoc?.primaryVersionId).toBe('version-2')
    expect(state.maskDoc?.areas).toHaveLength(1)
    expect(mocks.deleteMaskFiles).not.toHaveBeenCalled()
  })
})

describe('mask primary version mismatch', () => {
  it('asks before replacing with another version of the same record', async () => {
    useImageGeneratorStore.setState({
      maskSourceRecordId: 'record-1',
      maskDoc: { ...currentDoc(), primaryVersionId: 'version-1' },
    })

    const isChosen = await chooseMaskPrimary(
      {
        ...upload('next'),
        sourceRecordId: 'record-1',
        refVersionId: 'version-2',
      },
      'record-1',
    )

    const state = useImageGeneratorStore.getState()

    expect(isChosen).toBe(true)
    expect(mocks.confirm).toHaveBeenCalledTimes(1)
    expect(state.maskDoc?.primaryVersionId).toBe('version-2')
    expect(state.maskDoc?.areas).toEqual([])
  })

  it('reads the primary version from its upload when the doc has none', async () => {
    useImageGeneratorStore.setState({
      maskSourceRecordId: 'record-1',
      maskDoc: currentDoc(),
      uploadsById: {
        old: { ...upload('old'), sourceRecordId: 'record-1', refVersionId: 'version-1' },
      },
    })

    const isChosen = await chooseMaskPrimary(
      {
        ...upload('next'),
        sourceRecordId: 'record-1',
        refVersionId: 'version-2',
      },
      'record-1',
    )

    expect(isChosen).toBe(true)
    expect(mocks.confirm).toHaveBeenCalledTimes(1)
  })
})

describe('mask restore over an existing mask', () => {
  it('discards the previous doc brush files', () => {
    useImageGeneratorStore.getState().restoreMask({
      doc: { ...currentDoc(), primaryImageId: 'next', areas: [] },
      primaryImageId: 'next',
      sourceRecordId: null,
      prompt: 'next prompt',
      masks: [],
      uploads: [],
    })

    expect(mocks.deleteMaskFiles).toHaveBeenCalledWith(['mask-one'])
  })
})
