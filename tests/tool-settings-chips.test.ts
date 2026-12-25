import { describe, expect, it } from 'vitest'

import type { ToolInputs } from '@/core/tools/tool-inputs'
import {
  toolEngineLine,
  toolSettingChips,
  type ToolSettingsParams,
} from '@/core/tools/tool-settings'
import { TOOL_ROLES, type ToolRole } from '@/core/tools/tool-types'

const BASE = {
  engine: 'builtin' as const,
  modelId: null,
  engineLabel: 'Local',
  fps: null,
  resultSize: null,
}

function labels(
  role: ToolRole,
  inputs: ToolInputs,
  extra: Partial<Pick<ToolSettingsParams, 'engineLabel' | 'fps'>> = {},
) {
  return toolSettingChips({ ...BASE, role, inputs, ...extra })
}

describe('tool setting chips', () => {
  it('lists the upscale model, target and result size', () => {
    const chips = toolSettingChips({
      ...BASE,
      role: 'upscale',
      inputs: { scale: 4, modelId: 'realesr-x4v3' },
      resultSize: { width: 3840, height: 2160 },
    })

    expect(
      chips.map((chip) => {
        return chip.label
      }),
    ).toEqual(['Fast', '4x', '3840×2160'])
  })

  it('defaults a missing upscale model to Fast, not the engine name', () => {
    expect(
      labels('upscale_video', { scale: 2 }).map((chip) => {
        return chip.label
      }),
    ).toEqual(['Fast', '2x'])
  })

  it('treats the builtin placeholder model id as the default model', () => {
    expect(
      labels('upscale', { scale: 2, modelId: 'builtin' }).map((chip) => {
        return chip.label
      }),
    ).toEqual(['Fast', '2x'])
  })
})

describe('other role chips', () => {
  it('shows the restore model', () => {
    expect(
      labels('restore', { kind: 'faces' }).map((chip) => {
        return chip.label
      }),
    ).toEqual(['Faces'])
  })

  it('shows the remove background engine', () => {
    expect(
      labels('remove_background', { edge: 'soft' }, { engineLabel: 'ComfyUI' }).map((chip) => {
        return chip.label
      }),
    ).toEqual(['ComfyUI'])
  })

  it('shows the smooth motion factor and fps', () => {
    expect(
      labels('smooth_motion', { mode: '4x' }, { fps: 24 }).map((chip) => {
        return chip.label
      }),
    ).toEqual(['4x', '24 fps'])
  })

  it('shows the clean up engine', () => {
    expect(
      labels('clean_up', { engine: 'quality', maskId: 'mask-one' }).map((chip) => {
        return chip.label
      }),
    ).toEqual(['Quality'])
  })

  it('shows the blur strength', () => {
    expect(
      labels('blur_background', { strength: 40 }).map((chip) => {
        return chip.label
      }),
    ).toEqual(['40%'])
  })
})

describe('tool engine line', () => {
  it('builds the local engine line from the model tier', () => {
    expect(
      toolEngineLine({
        role: 'upscale',
        engine: 'builtin',
        inputs: { scale: 2, modelId: 'realesr-x4v3' },
        modelId: 'realesr-x4v3',
        endpointId: null,
      }).model,
    ).toBe('Local · Fast')
  })

  it('defaults a missing local model to Fast', () => {
    expect(
      toolEngineLine({
        role: 'upscale',
        engine: 'builtin',
        inputs: { scale: 2 },
        modelId: null,
        endpointId: null,
      }).model,
    ).toBe('Local · Fast')
  })

  it('uses the restore kind as the local model', () => {
    expect(
      toolEngineLine({
        role: 'restore',
        engine: 'builtin',
        inputs: { kind: 'faces' },
        modelId: null,
        endpointId: null,
      }).model,
    ).toBe('Local · Faces')
  })

  it('builds the custom engine line with its endpoint and legacy inputs without the prefix', () => {
    expect(
      toolEngineLine({
        role: 'upscale',
        engine: 'custom',
        inputs: { scale: 2 },
        modelId: 'seedvr2-3b',
        endpointId: 'ep-one',
      }),
    ).toEqual({ engine: 'ComfyUI', model: 'seedvr2-3b', endpoint: 'ep-one' })
  })
})

const ROLE_INPUTS: Record<ToolRole, ToolInputs> = {
  upscale: { scale: 2 },
  remove_background: { edge: 'soft' },
  segment: { points: [{ x: 1, y: 1, label: 0 }] },
  mask_apply: { maskIds: ['mask'], invert: false, grow: 2, feather: 8 },
  inpaint: { prompt: 'clean up' },
  upscale_video: { scale: 2 },
  remove_background_video: { edge: 'soft' },
  clean_up: { engine: 'fast', maskId: 'f0b1f0b1-0b1f-4b1f-8b1f-0b1f0b1f0b1f' },
  restore: { kind: 'faces' },
  blur_background: { strength: 50 },
  smooth_motion: { mode: 'slow' },
  depth_map: { invert: false, detail: 'standard' },
  depth_map_video: { invert: false, detail: 'standard' },
  grade: { strength: 80 },
  grade_video: { strength: 80 },
  restore_video: { kind: 'faces' },
  unknown: { scale: 2 },
}

describe('tool chip coverage', () => {
  it('gives every tool role at least one chip', () => {
    for (const role of TOOL_ROLES) {
      const chips = toolSettingChips({ ...BASE, role, inputs: ROLE_INPUTS[role] })

      expect(chips.length, role).toBeGreaterThan(0)
    }
  })
})
