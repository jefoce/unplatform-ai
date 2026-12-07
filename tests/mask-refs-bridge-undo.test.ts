import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  DEFAULT_IMAGE_PRESET_ID,
  findImagePreset,
  setRuntimeImagePresets,
} from '@/core/presets/image'
import { maskRefsBridge } from '@/features/image-generator/mask-refs-bridge'
import { useImageGeneratorStore } from '@/features/image-generator/store'

import { imagePreset } from './helpers/image-presets'
import { required } from './helpers/required'

const mocks = vi.hoisted(() => {
  return {
    undo: null as null | (() => void),
  }
})

vi.mock('sonner', () => {
  return {
    toast: {
      info: vi.fn((_message: string, options: { action: { onClick: () => void } }) => {
        mocks.undo = options.action.onClick
      }),
      success: vi.fn(),
      error: vi.fn(),
    },
  }
})

const defaultPreset = required(findImagePreset(DEFAULT_IMAGE_PRESET_ID), 'the default image preset')

const blockedPreset = { ...imagePreset('seedream-5-0-flash'), referenceMax: 0 }

const blockedReason = `${blockedPreset.title} can't use reference images for masks.`

describe('mask refs bridge model switch', () => {
  afterEach(() => {
    setRuntimeImagePresets([])
    useImageGeneratorStore.setState({ presetId: DEFAULT_IMAGE_PRESET_ID })
    mocks.undo = null
    vi.clearAllMocks()
  })

  it('restores the previous model from Undo', () => {
    const blockedId = 'test.blocked-guide'
    const runtimePreset = { ...blockedPreset, id: blockedId }

    setRuntimeImagePresets([runtimePreset])
    useImageGeneratorStore.setState({ presetId: blockedId })

    const bridge = maskRefsBridge()

    expect(bridge.getModelReason()).toBe(blockedReason)

    bridge.onSwitchModel()

    expect(useImageGeneratorStore.getState().presetId).toBe(defaultPreset.id)
    expect(bridge.getModelReason()).toBeNull()
    expect(mocks.undo).toBeTypeOf('function')

    mocks.undo?.()

    expect(useImageGeneratorStore.getState().presetId).toBe(blockedId)
    expect(bridge.getModelReason()).toBe(blockedReason)
  })
})
