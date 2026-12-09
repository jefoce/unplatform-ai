import { describe, expect, it } from 'vitest'

import type { ToolInputs } from '@/core/tools/tool-inputs'
import {
  toolEngineLine,
  toolSettingChips,
  type ToolSettingsParams,
} from '@/core/tools/tool-settings'
import type { ToolRole } from '@/core/tools/tool-types'

const BASE = { engineLabel: 'Local', fps: null, resultSize: null }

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

  it('covers the video upscale role', () => {
    expect(labels('upscale_video', { scale: 2 }).map((chip) => {return chip.label})).toEqual(['Local', '2x'])
  })

  it('shows the restore model', () => {
    expect(labels('restore', { kind: 'faces' }).map((chip) => {return chip.label})).toEqual(['Faces'])
  })

  it('shows the remove background engine', () => {
    expect(
      labels('remove_background', { edge: 'soft' }, { engineLabel: 'ComfyUI' }).map((chip) => {
        return chip.label
      }),
    ).toEqual(['ComfyUI'])
  })

  it('shows the smooth motion factor and fps', () => {
    expect(labels('smooth_motion', { mode: '4x' }, { fps: 24 }).map((chip) => {return chip.label})).toEqual([
      '4x',
      '24 fps',
    ])
  })

  it('shows the clean up engine', () => {
    expect(
      labels('clean_up', { engine: 'quality', maskId: 'mask-one' }).map((chip) => {return chip.label}),
    ).toEqual(['Quality'])
  })

  it('shows the blur strength', () => {
    expect(labels('blur_background', { strength: 40 }).map((chip) => {return chip.label})).toEqual(['40%'])
  })

  it('builds the local engine line from the model tier', () => {
    expect(
      toolEngineLine({ engine: 'builtin', modelId: 'realesr-x4v3', endpointId: null }).model,
    ).toBe('Local · Fast')
  })

  it('builds the custom engine line with its endpoint', () => {
    expect(
      toolEngineLine({ engine: 'custom', modelId: 'seedvr2-3b', endpointId: 'ep-one' }),
    ).toEqual({ engine: 'ComfyUI', model: 'ComfyUI · seedvr2-3b', endpoint: 'ep-one' })
  })
})
