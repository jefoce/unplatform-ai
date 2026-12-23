import { isNil } from 'lodash-es'

import type { LocalPresetOption } from '@/core/presets/common/local-options'
import type { LocalLora, LocalRun } from '@/core/schemas/local-run'

const EMPTY_RUN: LocalRun = { preset: null, loras: [] }

export function strengthOf(loras: readonly LocalLora[], id: string): number {
  const found = loras.find((lora) => {
    return lora.id === id
  })

  return found?.strength ?? 0
}

/** The mix with one strength changed. A LoRA at 0 leaves it. */
export function withStrength(run: LocalRun | null, change: LocalLora): LocalRun {
  const current = run ?? EMPTY_RUN

  const others = current.loras.filter((lora) => {
    return lora.id !== change.id
  })

  if (change.strength === 0) {
    return { ...current, loras: others }
  }

  return { ...current, loras: [...others, change] }
}

/** Every strength back to 0. */
export function withoutLoras(run: LocalRun | null): LocalRun {
  return { ...(run ?? EMPTY_RUN), loras: [] }
}

/** A preset replaces the whole mix, so what is on screen is what runs. */
export function runOfPreset(preset: LocalPresetOption | undefined): LocalRun | null {
  if (isNil(preset)) {
    return null
  }

  return { preset: preset.id, loras: [...preset.loras] }
}
