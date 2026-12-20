'use client'

import { SeedControl } from '@/features/generator/options/SeedControl'

import { currentImagePreset } from '../preset'
import { useImageGeneratorStore } from '../store'

/** Random / fixed seed chip for the image bar. Custom workflows always show it. */
export function ImageSeedChip() {
  const seed = useImageGeneratorStore((state) => {
    return state.seed
  })

  const setSeed = useImageGeneratorStore((state) => {
    return state.setSeed
  })

  const preset = currentImagePreset(
    useImageGeneratorStore((state) => {
      return state.presetId
    }),
  )

  const isCustom = preset.family === 'custom'

  if (!preset.seed && !isCustom) {
    return null
  }

  const isDisabled = isCustom && !preset.seed

  return <SeedControl size="bar" seed={seed} onChange={setSeed} isDisabled={isDisabled} />
}
