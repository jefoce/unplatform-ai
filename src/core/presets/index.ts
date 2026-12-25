import { isNil } from 'lodash-es'

import { primaryBinding } from './common/bindings'
import { FLUX_31_VIDEO } from './video/flux/flux-3-1-video'
import { FLUX_VIDEO_EDIT } from './video/flux/flux-video-edit'
import { GEMINI_OMNI_12_FLASH } from './video/gemini/gemini-omni-1.2-flash'
import { MUSE_VIDEO_2 } from './video/meta/muse-video-2'
import { MINIMAX_H3 } from './video/minimax/minimax-h3'
import { MINIMAX_H3_MAX } from './video/minimax/minimax-h3-max'
import { ALEPH_2 } from './video/runway/aleph-2'
import { SEEDANCE_20 } from './video/seedance/seedance-2.0'
import { SEEDANCE_20_MINI } from './video/seedance/seedance-2.0-mini'
import { SEEDANCE_25 } from './video/seedance/seedance-2.5'
import { SEEDANCE_25_FLASH } from './video/seedance/seedance-2.5-flash'
import { SEEDANCE_26 } from './video/seedance/seedance-2.6'
import type { VideoPreset } from './video/types'
import { HAPPYWAN } from './video/wan/happywan'
import { WAN_30 } from './video/wan/wan-3.0'
import { WAN_30_PRIME } from './video/wan/wan-3.0-prime'

export const VIDEO_PRESETS = [
  WAN_30,
  WAN_30_PRIME,
  HAPPYWAN,
  SEEDANCE_20,
  SEEDANCE_20_MINI,
  SEEDANCE_25,
  SEEDANCE_25_FLASH,
  SEEDANCE_26,
  FLUX_31_VIDEO,
  GEMINI_OMNI_12_FLASH,
  MINIMAX_H3,
  MINIMAX_H3_MAX,
  MUSE_VIDEO_2,
] as const satisfies readonly VideoPreset[]

/**
 * Models that only edit. A list of their own keeps them out of Frames and References.
 */
export const EDIT_ONLY_VIDEO_PRESETS = [
  FLUX_VIDEO_EDIT,
  ALEPH_2,
] as const satisfies readonly VideoPreset[]

export const DEFAULT_VIDEO_PRESET_ID = 'wan-3.0'

/** Model of the Edit mode before one was picked. */
export const DEFAULT_EDIT_PRESET_ID = 'flux-video-edit'

const runtimePresets = new Map<string, VideoPreset>()

/** Runtime presets from the model catalog, replaced on every catalog refresh. */
export function setRuntimeVideoPresets(presets: readonly VideoPreset[]): void {
  runtimePresets.clear()

  for (const preset of presets) {
    runtimePresets.set(preset.id, preset)
  }
}

export const findPreset = (id: string | undefined): VideoPreset | null => {
  if (isNil(id)) {
    return null
  }

  return (
    [...VIDEO_PRESETS, ...EDIT_ONLY_VIDEO_PRESETS].find((preset) => {
      return preset.id === id
    }) ??
    runtimePresets.get(id) ??
    null
  )
}

/** Display fallback only. Submissions must use findPreset. */
export const getPreset = (id: string): VideoPreset => {
  return findPreset(id) ?? VIDEO_PRESETS[0]
}

/** Shortest duration to submit: the provider minimum raised to the billing floor. */
export const minDuration = (preset: VideoPreset): number => {
  return Math.max(preset.duration.min, primaryBinding(preset).pricing.minBillableSec ?? 0)
}
