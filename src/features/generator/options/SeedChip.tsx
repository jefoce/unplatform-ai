'use client'

import { getPreset } from '@/core/presets'

import { useGeneratorStore } from '../store/store'
import { SeedControl } from './SeedControl'

/** Random / fixed seed chip for the video bar. Custom workflows always show it. */
export function SeedChip() {
  const seed = useGeneratorStore((state) => {
    return state.seed
  })

  const setSeed = useGeneratorStore((state) => {
    return state.setSeed
  })

  const preset = getPreset(
    useGeneratorStore((state) => {
      return state.presetId
    }),
  )

  const isCustom = preset.family === 'custom'

  if (!preset.seed && !isCustom) {
    return null
  }

  const isDisabled = isCustom && !preset.seed

  return <SeedControl size="sm" seed={seed} onChange={setSeed} isDisabled={isDisabled} />
}
