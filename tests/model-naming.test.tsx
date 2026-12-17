// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { BUILTIN_MODELS } from '@/core/models/builtin-models'
import { MODEL_TIER_IDS_BY_ROLE } from '@/core/models/model-constants'
import { builtinModelName } from '@/core/models/model-names'
import { type ModelInstallView, modelTierLabel } from '@/core/models/model-types'
import {
  modelMissingError,
  type ToolAvailabilityEntry,
  toolErrorText,
} from '@/core/tools/tool-types'
import { DownloadModelConfirmRow } from '@/features/tools/download-model-confirm-row'
import { modelOptionLabel } from '@/features/tools/tool-sources'

afterEach(() => {
  cleanup()
})

function rifeModel(): ModelInstallView {
  return {
    id: 'rife-4',
    toolRole: 'smooth_motion',
    title: 'Smooth motion',
    tier: 'balanced',
    floor: 2048,
    license: { id: 'MIT', url: 'https://opensource.org/licenses/MIT' },
    licenseNotice: null,
    state: 'absent',
    bytesOnDisk: 0,
    totalBytes: 19_777_901,
    error: null,
    errorKind: null,
  }
}

const SMOOTH_SOURCE: ToolAvailabilityEntry = {
  role: 'smooth_motion',
  engine: 'builtin',
  endpointId: null,
  modelId: 'rife-4',
  title: 'Smooth motion',
  kind: 'video',
  maskMax: 0,
  priceUsd: null,
  tier: 'balanced',
  installed: true,
  outdated: false,
  minFreeMemoryMb: null,
  sizeBytes: null,
  toolOptions: [],
  restore: null,
  fps: null,
}

describe('built-in model naming', () => {
  it('gives every pack a display name that is not its id', () => {
    for (const model of BUILTIN_MODELS) {
      expect(model.name.length).toBeGreaterThan(0)
      expect(model.name).not.toBe(model.id)
    }
  })

  it('gives every pack in a tiered role one of its tiers', () => {
    for (const model of BUILTIN_MODELS) {
      const tiers = MODEL_TIER_IDS_BY_ROLE[model.role]

      if (tiers.length === 0) {
        continue
      }

      if (model.tier === undefined) {
        throw new Error(`${model.id} has no tier`)
      }

      expect(tiers).toContain(model.tier)
    }
  })

  it('names the smooth motion pack and its tier', () => {
    expect(builtinModelName('rife-4')).toBe('Smooth motion')
    expect(modelTierLabel('balanced')).toBe('Balanced')
    expect(modelOptionLabel(SMOOTH_SOURCE)).toBe('Balanced')
  })

  it('lists the pack name, tier and license without the pack id', () => {
    const { container } = render(<DownloadModelConfirmRow model={rifeModel()} />)
    const text = container.textContent ?? ''

    expect(text).toContain('Smooth motion')
    expect(text).toContain('Balanced')
    expect(text).toContain('MIT')
    expect(text).not.toContain('rife-4')
  })

  it('names a missing pack instead of its id', () => {
    const text = toolErrorText(modelMissingError('rife-4'))

    expect(text).toContain('Smooth motion')
    expect(text).not.toContain('rife-4')
  })
})
