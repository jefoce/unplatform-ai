import { DEFAULT_EDIT_PRESET_ID, DEFAULT_VIDEO_PRESET_ID, getPreset } from '@/core/presets'
import type { PresetIcon } from '@/core/presets/common/icon'
import type { GenerationInput, GeneratorTab } from '@/core/schemas/generation-record'
import type { LocalRun } from '@/core/schemas/local-run'

type PromptMap = Record<GeneratorTab, string>

/**
 * Model, settings and references of the side that is not on show.
 * Edit keeps its own, so switching to it never changes what Frames was set to.
 */
type ParkedDraft = Pick<
  GeneratorDraft,
  | 'presetId'
  | 'references'
  | 'audio'
  | 'duration'
  | 'aspectRatio'
  | 'resolution'
  | 'quality'
  | 'seed'
  | 'local'
  | 'modelTitle'
  | 'modelBadge'
  | 'modelIcon'
>

export interface GeneratorDraft extends Omit<GenerationInput, 'prompt' | 'local'> {
  local: LocalRun | null
  prompts: PromptMap
  parked: ParkedDraft | null
  modelTitle: string | null
  modelBadge: string | null
  modelIcon: PresetIcon
}

/** Plain GenerationInput snapshot of the draft, without actions or upload cache. */
export function inputFromState(state: Omit<GeneratorDraft, 'parked'>): GenerationInput {
  return {
    presetId: state.presetId,
    tab: state.tab,
    prompt: state.prompts[state.tab],
    audio: state.audio,
    duration: state.duration,
    aspectRatio: state.aspectRatio,
    resolution: state.resolution,
    quality: state.quality,
    frames: { ...state.frames },
    references: [...state.references],
    editSource: state.editSource,
    seed: state.seed,
    local: state.local,
  }
}

function presetDefaults(presetId: string): ParkedDraft {
  const preset = getPreset(presetId)

  return {
    presetId: preset.id,
    references: [],
    audio: preset.audio.default,
    duration: preset.duration.default,
    aspectRatio: preset.defaultAspectRatio,
    resolution: preset.defaultResolution,
    quality: preset.defaultQuality,
    seed: null,
    local: null,
    modelTitle: null,
    modelBadge: null,
    modelIcon: 'sparkles',
  }
}

/**
 * Swaps the parked side in when a tab change crosses into or out of Edit.
 */
export function sideFor(state: GeneratorDraft, tab: GeneratorTab): Partial<GeneratorDraft> {
  const isEdit = tab === 'edit'

  if (isEdit === (state.tab === 'edit')) {
    return {}
  }

  const fallbackId = isEdit ? DEFAULT_EDIT_PRESET_ID : DEFAULT_VIDEO_PRESET_ID

  const parked: ParkedDraft = {
    presetId: state.presetId,
    references: state.references,
    audio: state.audio,
    duration: state.duration,
    aspectRatio: state.aspectRatio,
    resolution: state.resolution,
    quality: state.quality,
    seed: state.seed,
    local: state.local,
    modelTitle: state.modelTitle,
    modelBadge: state.modelBadge,
    modelIcon: state.modelIcon,
  }

  return { ...(state.parked ?? presetDefaults(fallbackId)), parked }
}

/** Default draft for the default preset. */
export function defaults(): GeneratorDraft {
  return {
    ...presetDefaults(DEFAULT_VIDEO_PRESET_ID),
    tab: 'frames',
    prompts: { frames: '', references: '', edit: '', unknown: '' },
    parked: null,
    frames: { start: null, end: null },
    editSource: null,
  }
}
