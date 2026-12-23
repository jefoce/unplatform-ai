import { isEmpty, isNil } from 'lodash-es'

import type { LocalLora, LocalRun } from '../../schemas/local-run'

/** Saved presets are built and switched off for now. Turn this on to show them again. */
export const HAS_LOCAL_PRESETS: boolean = false

export interface LocalLoraOption {
  id: string
  name: string

  /** Words the prompt needs for it to act. */
  trigger: string | null
}

export interface LocalPresetOption {
  id: string
  name: string

  /** Resolution the preset picks. Null keeps the current one. */
  resolution: string | null
  loras: readonly LocalLora[]
}

/** What the tab offers for a model on this Mac. Absent for every other model. */
export interface LocalOptions {
  loras: readonly LocalLoraOption[]
  presets: readonly LocalPresetOption[]

  /** The model takes LoRAs, even while none is installed. */
  hasLoras: boolean
}

/** The draft's choices that this model still has. Null when none is left. */
export function localRunFor(
  run: LocalRun | null | undefined,
  options: LocalOptions | undefined,
): LocalRun | null {
  if (isNil(run) || isNil(options)) {
    return null
  }

  const loras = run.loras.filter((lora) => {
    return options.loras.some((option) => {
      return option.id === lora.id
    })
  })

  const isKnown = options.presets.some((option) => {
    return option.id === run.preset
  })

  const hasPreset = HAS_LOCAL_PRESETS && isKnown
  const preset = hasPreset ? run.preset : null

  if (isNil(preset) && isEmpty(loras)) {
    return null
  }

  return { preset, loras }
}
