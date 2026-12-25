import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useImageToolModeStore } from '@/features/image-generator/image-tool-mode-store'
import { maskModePlan } from '@/features/image-generator/mask-mode-plan'
import { prepareMaskMode } from '@/features/image-generator/prepare-mask-mode'
import { defaultMaskPreset } from '@/features/image-generator/preset'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { confirmAction } from '@/ui/confirm'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'

vi.mock('@/ui/confirm', () => {
  return {
    confirmAction: vi.fn(),
  }
})

const unsupported = { ...SEEDREAM_5_FLASH, referenceMax: 0 }

beforeEach(() => {
  vi.mocked(confirmAction).mockReset()
  useImageToolModeStore.getState().exit()
  useImageGeneratorStore.getState().setPreset(SEEDREAM_5_FLASH.id)
})

describe('maskModePlan', () => {
  it('opens directly for a supported model outside tool mode', () => {
    expect(maskModePlan({ toolKind: null, preset: SEEDREAM_5_FLASH, target: null })).toEqual({
      kind: 'open',
    })
  })

  it('confirms leaving a tool mode', () => {
    const plan = maskModePlan({ toolKind: 'restore', preset: SEEDREAM_5_FLASH, target: null })

    expect(plan).toMatchObject({ kind: 'confirm', isModelSwitch: false })
    expect(plan.kind === 'confirm' && plan.message).toContain('Restore')
  })

  it('confirms switching a model that cannot take a mask', () => {
    const plan = maskModePlan({
      toolKind: null,
      preset: unsupported,
      target: SEEDREAM_5_FLASH,
    })

    expect(plan).toMatchObject({
      kind: 'confirm',
      targetId: SEEDREAM_5_FLASH.id,
      isModelSwitch: true,
    })
  })

  it('blocks when no mask model is available', () => {
    const plan = maskModePlan({ toolKind: null, preset: unsupported, target: null })

    expect(plan.kind).toBe('blocked')
  })
})

describe('prepareMaskMode', () => {
  it('changes nothing when the warning is cancelled', async () => {
    const target = defaultMaskPreset()

    if (target !== null) {
      useImageGeneratorStore.getState().setPreset(target.id)
    }

    useImageToolModeStore.getState().enter('restore')
    vi.mocked(confirmAction).mockResolvedValue(false)

    await expect(prepareMaskMode()).resolves.toBe(false)
    expect(useImageToolModeStore.getState().toolKind).toBe('restore')
  })

  it('leaves the tool when the warning is confirmed', async () => {
    const target = defaultMaskPreset()

    if (target !== null) {
      useImageGeneratorStore.getState().setPreset(target.id)
    }

    useImageToolModeStore.getState().enter('restore')
    vi.mocked(confirmAction).mockResolvedValue(true)

    await expect(prepareMaskMode()).resolves.toBe(true)
    expect(useImageToolModeStore.getState().toolKind).toBeNull()
  })
})
