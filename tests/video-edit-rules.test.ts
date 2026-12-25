import { describe, expect, it } from 'vitest'

import { inputForSubmit } from '../src/core/input-for-submit'
import { EDIT_ONLY_VIDEO_PRESETS, findPreset, getPreset, VIDEO_PRESETS } from '../src/core/presets'
import { primaryBinding } from '../src/core/presets/common/bindings'
import { videoEditSupport } from '../src/core/presets/video/edit'
import { GenerationRecordSchema } from '../src/core/schemas/generation-record'
import { inputIds } from '../src/core/submit-state'
import { validateInputDetails, validateSettings } from '../src/core/validation/video'
import catalog from './fixtures/openrouter/video-edit-models.json'
import { record } from './helpers/history'
import { editClip, editImage, editInput } from './helpers/video-edit'

const EDIT_IDS = ['happywan', 'gemini-omni-1.2-flash', 'muse-video-2', 'flux-video-edit', 'aleph-2']

function liveTasks(presetId: string): string[] | null {
  const { modelId } = primaryBinding(getPreset(presetId))

  return (
    catalog.data.find((model) => {
      return model.id === modelId
    })?.supported_tasks ?? null
  )
}

describe('which models can edit', () => {
  it('opens exactly the models with an edit block', () => {
    const open = [...VIDEO_PRESETS, ...EDIT_ONLY_VIDEO_PRESETS].filter((preset) => {
      return videoEditSupport(preset, { tasks: liveTasks(preset.id) }).canEdit
    })

    expect(
      open.map((preset) => {
        return preset.id
      }),
    ).toEqual(EDIT_IDS)
  })

  it('closes a model when the live list drops the task', () => {
    expect(videoEditSupport(getPreset('happywan'), { tasks: ['generate'] })).toEqual({
      canEdit: false,
      reason: 'Editing is not available right now',
    })
  })

  it('never opens a model from the live list alone', () => {
    expect(
      videoEditSupport(getPreset('seedance-2.6'), { tasks: ['generate', 'edit'] }).canEdit,
    ).toBe(false)
  })

  it('keeps every Edit model open while the catalog cannot be read', () => {
    expect(videoEditSupport(getPreset('flux-video-edit'), null).canEdit).toBe(true)
    expect(videoEditSupport(getPreset('aleph-2'), null).canEdit).toBe(true)
  })

  it('opens a model without a task list only when it sends no task', () => {
    expect(videoEditSupport(getPreset('flux-video-edit'), { tasks: null }).canEdit).toBe(false)
    expect(videoEditSupport(getPreset('aleph-2'), { tasks: null }).canEdit).toBe(true)
  })

  it('closes a model that sends no task when its list has no edit', () => {
    expect(videoEditSupport(getPreset('aleph-2'), { tasks: ['generate'] }).canEdit).toBe(false)

    expect(videoEditSupport(getPreset('aleph-2'), { tasks: ['generate', 'edit'] }).canEdit).toBe(
      true,
    )
  })

  it('omits the task only for a model the live list gives none', () => {
    for (const id of EDIT_IDS) {
      expect(getPreset(id).edit?.task, id).toBe(liveTasks(id) === null ? 'omit' : 'edit')
    }
  })

  it('finds edit-only models by id but keeps them out of the normal list', () => {
    for (const preset of EDIT_ONLY_VIDEO_PRESETS) {
      expect(findPreset(preset.id)).toBe(preset)

      expect(
        VIDEO_PRESETS.map((item) => {
          return item.id
        }),
      ).not.toContain(preset.id)
    }
  })
})

const CTX = { modelStatus: 'available', modelReason: null, remoteConfigured: true } as const

interface ErrorsParams {
  presetId: string
  input?: Parameters<typeof editInput>[1]
  clip?: Parameters<typeof editClip>[0]
  isRemote?: boolean
}

function errorsOf(params: ErrorsParams): string[] {
  const { presetId, input, clip, isRemote = true } = params

  return validateInputDetails({
    input: editInput(presetId, input),
    uploads: { clip: editClip(clip), one: editImage('one'), two: editImage('two') },
    preset: getPreset(presetId),
    ctx: { ...CTX, remoteConfigured: isRemote },
  }).validation.errors
}

describe('edit validation', () => {
  it.each(EDIT_IDS)('accepts a normal clip with %s', (presetId) => {
    expect(errorsOf({ presetId })).toEqual([])
  })

  it('asks for a clip and a prompt', () => {
    expect(errorsOf({ presetId: 'happywan', input: { editSource: null, prompt: ' ' } })).toEqual([
      'Add a video to edit',
      'Prompt is required',
    ])
  })

  it('names the limit and the real length', () => {
    expect(errorsOf({ presetId: 'flux-video-edit', clip: { durationSec: 22 } })).toEqual([
      'This model edits up to 15s. Your clip is 22s.',
    ])

    expect(errorsOf({ presetId: 'aleph-2', clip: { durationSec: 1.5 } })).toEqual([
      'This model needs at least 2s. Your clip is 1.5s.',
    ])
  })

  it('refuses a clip that is missing, unreadable, too large or not a video', () => {
    expect(errorsOf({ presetId: 'happywan', clip: { missing: true } })[0]).toContain('missing')
    expect(errorsOf({ presetId: 'happywan', clip: { durationSec: undefined } })).toHaveLength(1)
    expect(errorsOf({ presetId: 'happywan', input: { editSource: 'one' } })).toHaveLength(1)

    expect(
      errorsOf({ presetId: 'flux-video-edit', clip: { sizeBytes: 60 * 1024 * 1024 } }),
    ).toEqual(['This model takes clips up to 50 MB. Your clip is 60 MB.'])
  })

  it('takes images only where the model does', () => {
    const input = { references: ['one', 'two'] }

    expect(errorsOf({ presetId: 'gemini-omni-1.2-flash', input })).toEqual([])
    expect(errorsOf({ presetId: 'happywan', input })).toEqual([])
    expect(errorsOf({ presetId: 'flux-video-edit', input })).toHaveLength(1)
    expect(errorsOf({ presetId: 'happywan', input: { references: ['clip'] } })).toHaveLength(1)
  })

  it('names cloud storage when a model only reads links', () => {
    expect(errorsOf({ presetId: 'happywan', isRemote: false })).toEqual([
      'Needs cloud storage (R2)',
    ])
  })

  it('refuses models without an edit block, and edit-only models elsewhere', () => {
    expect(errorsOf({ presetId: 'wan-3.0' })).toEqual([
      `${getPreset('wan-3.0').title} cannot edit videos`,
    ])

    expect(errorsOf({ presetId: 'aleph-2', input: { tab: 'references' } })).toEqual([
      'Runway Aleph 2 only edits videos',
    ])
  })

  it('shows a price before the prompt is typed', () => {
    const result = validateSettings({
      input: editInput('happywan', { prompt: '' }),
      uploads: { clip: editClip() },
      preset: getPreset('happywan'),
    })

    expect(result.ok).toBe(true)
  })
})

describe('edit input', () => {
  it('counts the clip as an input file of the run', () => {
    expect(inputIds(editInput('happywan', { references: ['one'] }))).toEqual(['clip', 'one'])
  })

  it('drops the clip when another mode submits', () => {
    expect(inputForSubmit(editInput('happywan', { tab: 'references' }))).not.toHaveProperty(
      'editSource',
    )

    expect(inputForSubmit(editInput('happywan', { tab: 'frames' }))).not.toHaveProperty(
      'editSource',
    )

    expect(inputForSubmit(editInput('happywan')).editSource).toBe('clip')
  })

  it('loads old records without a clip and new ones with it', () => {
    const old = record('00000000-0000-4000-8000-000000000402')
    const edited = { ...old, input: editInput('happywan') }

    expect(GenerationRecordSchema.parse(old).input).not.toHaveProperty('editSource')

    expect(GenerationRecordSchema.parse(edited).input).toMatchObject({
      tab: 'edit',
      editSource: 'clip',
    })
  })
})
