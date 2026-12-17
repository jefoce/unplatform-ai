import { describe, expect, it } from 'vitest'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { defaultToolInputs } from '@/features/generator/generate/tool-bar-body'
import { useToolModeStore } from '@/features/image-generator/tool-mode-store'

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
    expect(defaultToolInputs('blur_background')).toEqual({ strength: 50 })
  })

  it('normalizes blur inputs to the picked engine range and default', () => {
    const custom = customBlur()

    useToolModeStore.getState().enter('blur_background')
    expect(useToolModeStore.getState().inputs).toEqual({ strength: 50 })

    useToolModeStore.getState().setSource(custom)
    expect(useToolModeStore.getState().inputs).toEqual({ strength: 20 })

    useToolModeStore.getState().setSource(null)
    expect(useToolModeStore.getState().inputs).toEqual({ strength: 50 })
  })

  it('clamps a picked value to the engine range', () => {
    useToolModeStore.getState().enter('blur_background')
    useToolModeStore.getState().setInputs({ strength: 90 })
    useToolModeStore.getState().setSource(customBlur())

    expect(useToolModeStore.getState().inputs).toEqual({ strength: 80 })
  })
})
