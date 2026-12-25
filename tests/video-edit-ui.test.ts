import { beforeEach, describe, expect, it, vi } from 'vitest'

import { type CatalogEntry, editReasonOf } from '@/core/catalog'
import { DEFAULT_EDIT_PRESET_ID, DEFAULT_VIDEO_PRESET_ID } from '@/core/presets'
import { EDIT_NEEDS_REMOTE } from '@/core/presets/video/edit'
import type { UploadItem } from '@/core/schemas/upload-item'
import { editClipSize, editFormatNote } from '@/core/video-edit/clip-format'
import { isOpenEditRun } from '@/core/video-edit/edit-runs'
import { editFallbackId, editModelsOf } from '@/features/generator/edit/edit-models'
import { mediaUse } from '@/features/generator/media-rules'
import { useGeneratorStore } from '@/features/generator/store/store'
import { inputFromState } from '@/features/generator/store/store-draft'
import { editRunView, isVideoEditRun } from '@/features/history/edit-runs/edit-run-view'

import { storedRecord } from './helpers/stored-record'

vi.mock('sonner', () => {
  return { toast: vi.fn() }
})

const CLIP: UploadItem = {
  id: 'clip',
  source: 'file',
  kind: 'video',
  mime: 'video/mp4',
  ext: '.mp4',
  originalName: 'clip.mp4',
  sizeBytes: 1000,
  createdAt: '2026-01-01T00:00:00.000Z',
  width: 1280,
  height: 720,
  durationSec: 8,
}

const IMAGE: UploadItem = { ...CLIP, id: 'image', kind: 'image', originalName: 'look.png' }

const state = () => {
  return useGeneratorStore.getState()
}

beforeEach(() => {
  state().reset()
})

describe('Edit side of the draft', () => {
  it('has its own model, prompt and images, and gives the others back', () => {
    state().setPreset('happywan')
    state().setResolution('480p')
    state().setPrompt('a harbor')
    state().setTab('edit')

    expect(state().presetId).toBe(DEFAULT_EDIT_PRESET_ID)
    expect(state().prompts.edit).toBe('')

    state().setPreset('gemini-omni-1.2-flash')
    state().addReferences([IMAGE])
    state().setPrompt('make it night')
    state().setTab('references')

    expect(state()).toMatchObject({ presetId: 'happywan', resolution: '480p', references: [] })

    state().setTab('edit')

    expect(state()).toMatchObject({
      presetId: 'gemini-omni-1.2-flash',
      references: ['image'],
      prompts: { frames: 'a harbor', edit: 'make it night' },
    })
  })

  it('drops images a model does not take', () => {
    state().setTab('edit')
    state().setPreset('happywan')
    state().addReferences([IMAGE])
    state().setPreset('aleph-2')

    expect(state().references).toEqual([])
  })

  it('loads a reused edit and keeps the model of Frames', () => {
    state().loadInput(
      {
        ...inputFromState(state()),
        presetId: 'muse-video-2',
        tab: 'edit',
        prompt: 'blue sky',
        editSource: 'clip',
      },
      [CLIP],
    )

    expect(state()).toMatchObject({ tab: 'edit', presetId: 'muse-video-2', editSource: 'clip' })
    expect(state().parked?.presetId).toBe(DEFAULT_VIDEO_PRESET_ID)

    state().setTab('frames')

    expect(state().presetId).toBe(DEFAULT_VIDEO_PRESET_ID)
  })

  it('offers a video for the slot and an image as a reference', () => {
    state().setTab('edit')
    state().setPreset('happywan')

    expect(mediaUse({ kind: 'upload', upload: CLIP }, state())).toMatchObject({
      label: 'Edit video',
      isDisabled: false,
    })

    expect(mediaUse({ kind: 'upload', upload: IMAGE }, state())).toMatchObject({
      label: 'Reference',
      isDisabled: false,
    })

    state().setEditSource(CLIP)

    expect(mediaUse({ kind: 'upload', upload: CLIP }, state()).isDisabled).toBe(true)
  })
})

function entry(presetId: string, edit?: CatalogEntry['edit']): CatalogEntry {
  return {
    modelId: presetId,
    presetId,
    provider: 'openrouter',
    status: 'available',
    reason: null,
    pricing: null,
    source: {
      kind: 'openrouter',
      instanceId: 'openrouter',
      badge: null,
      workflowName: null,
      local: false,
    },
    edit,
  }
}

const CAN_EDIT = { canEdit: true, reason: null }

const ENTRIES = [
  entry('wan-3.0'),
  entry('happywan', CAN_EDIT),
  entry('gemini-omni-1.2-flash', CAN_EDIT),
  entry('flux-video-edit', { canEdit: false, reason: 'Off' }),
]

describe('models of the Edit mode', () => {
  it('lists only models that edit, each blocked one with its reason', () => {
    const models = editModelsOf({ entries: ENTRIES, isRemoteConfigured: true })

    expect(
      models.entries.map((item) => {
        return [item.presetId, item.reason]
      }),
    ).toEqual([
      ['happywan', null],
      ['gemini-omni-1.2-flash', null],
      ['flux-video-edit', 'Off'],
    ])
  })

  it('keeps only the model that takes the clip inline without cloud storage', () => {
    const models = editModelsOf({ entries: ENTRIES, isRemoteConfigured: false })

    expect(models.entries[0]?.reason).toBe(EDIT_NEEDS_REMOTE)
    expect(editFallbackId(models, 'happywan')).toBe('gemini-omni-1.2-flash')
    expect(editFallbackId(models, 'gemini-omni-1.2-flash')).toBeNull()
  })

  it('blocks a model nobody has checked', () => {
    expect(editReasonOf(entry('happywan'))).toMatch('not checked yet')
    expect(editReasonOf(entry('happywan', CAN_EDIT))).toBeNull()
    expect(editReasonOf(null)).toBeNull()
  })
})

describe('format of a clip', () => {
  const MUSE = {
    fps: 24,
    isExactFps: true,
    sizes: [
      { width: 1280, height: 720 },
      { width: 720, height: 1280 },
    ],
    maxSize: null,
  }

  const ALEPH = { fps: 30, isExactFps: false, sizes: null, maxSize: { width: 1920, height: 1080 } }

  it('takes the nearest size of the same shape and refuses other shapes', () => {
    expect(editClipSize({ width: 1920, height: 1088 }, MUSE)).toEqual({ width: 1280, height: 720 })
    expect(editClipSize({ width: 1000, height: 1000 }, MUSE)).toBeNull()

    expect(editClipSize({ width: 2160, height: 3840 }, ALEPH)).toEqual({
      width: 1080,
      height: 1920,
    })
  })

  it('says what the app sends', () => {
    expect(editFormatNote({ width: 1920, height: 1080 }, MUSE)).toBe('Sent at 24 fps, 1280×720')
    expect(editFormatNote({ width: 1280, height: 720 }, ALEPH)).toBeNull()
    expect(editFormatNote({ width: 1280, height: 720 }, null)).toBeNull()
  })
})

describe('run of an edit', () => {
  const attachedTo = { recordId: 'source', versionId: 'version' }

  it('shows on the video it changes', () => {
    const run = editRunView(storedRecord('run', { status: 'in_progress', attachedTo }))

    expect(run).toMatchObject({ recordId: 'source', status: 'running', label: 'Edit' })
    expect(run && isVideoEditRun(run)).toBe(true)
    expect(editRunView(storedRecord('own', { status: 'in_progress' }))).toBeNull()
  })

  it('stays open after a failure, but not after its version was deleted', () => {
    const failed = storedRecord('run', { status: 'failed', error: 'No', attachedTo })

    expect(editRunView(failed)).toMatchObject({ status: 'failed', isFailed: true })
    expect(isOpenEditRun(failed)).toBe(true)
    expect(isOpenEditRun(storedRecord('run', { status: 'cancelled', attachedTo }))).toBe(false)
    expect(isOpenEditRun(storedRecord('run', { status: 'completed', attachedTo }))).toBe(false)
  })
})
