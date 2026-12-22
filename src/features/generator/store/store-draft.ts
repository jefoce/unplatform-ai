import { DEFAULT_VIDEO_PRESET_ID, getPreset } from '@/core/presets'
import type { PresetIcon } from '@/core/presets/common/icon'
import type { GenerationInput, GeneratorTab } from '@/core/schemas/generation-record'
import type { LocalRun } from '@/core/schemas/local-run'

type PromptMap = Record<GeneratorTab, string>

export interface GeneratorDraft extends Omit<GenerationInput, 'prompt' | 'local'> {
  local: LocalRun | null
  prompts: PromptMap
  modelTitle: string | null
  modelBadge: string | null
  modelIcon: PresetIcon
}

/** Plain GenerationInput snapshot of the draft, without actions or upload cache. */
export function inputFromState(state: GeneratorDraft): GenerationInput {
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
    seed: state.seed,
    local: state.local,
  }
}

/** Default draft for the default preset. */
export function defaults(): GeneratorDraft {
  const preset = getPreset(DEFAULT_VIDEO_PRESET_ID)

  return {
    presetId: preset.id,
    tab: 'frames',
    prompts: { frames: '', references: '', unknown: '' },
    audio: preset.audio.default,
    duration: preset.duration.default,
    aspectRatio: preset.defaultAspectRatio,
    resolution: preset.defaultResolution,
    quality: preset.defaultQuality,
    frames: { start: null, end: null },
    references: [],
    seed: null,
    local: null,
    modelTitle: null,
    modelBadge: null,
    modelIcon: 'sparkles',
  }
}
