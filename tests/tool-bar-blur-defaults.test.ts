import { describe, expect, it } from 'vitest'

import { toolDefaultInputs } from '@/core/tools/tool-option-specs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { useImageToolModeStore } from '@/features/image-generator/image-tool-mode-store'

function customBlur(): ToolAvailabilityEntry {
  return {
    role: 'blur_background',
    engine: 'custom',
    endpointId: 'endpoint-one',
    modelId: 'blur-custom',
    title: 'Custom Blur',
    kind: 'image',
    maskMax: 0,
    priceUsd: null,
    tier: null,
    installed: true,
    outdated: false,
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: [
      {
        name: 'blur_background.strength',
        kind: 'number',
        min: 0,
        max: 80,
        step: 2,
        default: 20,
      },
    ],
    restore: null,
    fps: null,
  }
}

describe('blur tool defaults', () => {
  it('starts the bar blur at 50', () => {
    expect(toolDefaultInputs('blur_background')).toEqual({ strength: 50 })
  })

  it('normalizes blur inputs to the picked engine range and default', () => {
    const custom = customBlur()

    useImageToolModeStore.getState().enter('blur_background')
    expect(useImageToolModeStore.getState().inputs).toEqual({ strength: 50 })

    useImageToolModeStore.getState().setSource(custom)
    expect(useImageToolModeStore.getState().inputs).toEqual({ strength: 20 })

    useImageToolModeStore.getState().setSource(null)
    expect(useImageToolModeStore.getState().inputs).toEqual({ strength: 50 })
  })

  it('clamps a picked value to the engine range', () => {
    useImageToolModeStore.getState().enter('blur_background')
    useImageToolModeStore.getState().setInputs({ strength: 90 })
    useImageToolModeStore.getState().setSource(customBlur())

    expect(useImageToolModeStore.getState().inputs).toEqual({ strength: 80 })
  })
})
