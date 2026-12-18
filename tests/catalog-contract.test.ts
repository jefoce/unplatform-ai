import { describe, expect, it } from 'vitest'

import { VIDEO_PRESETS } from '../src/core/presets'
import { IMAGE_PRESETS } from '../src/core/presets/image'
import { IMAGE_CONTRACT_CHECKS } from './helpers/catalog-contract-image'
import { VIDEO_CONTRACT_CHECKS } from './helpers/catalog-contract-video'
import { loadCatalogSnapshot } from './helpers/catalog-snapshot'

interface CheckRow {
  presetId: string
  capability: string
  violations: readonly string[]
}

const snapshot = loadCatalogSnapshot()

function expectRow(row: CheckRow): void {
  const detail = row.violations.join(' | ')

  expect(row.violations, `${row.presetId} ${row.capability}: ${detail}`).toEqual([])
}

describe('video catalog contract', () => {
  for (const check of VIDEO_CONTRACT_CHECKS) {
    it.each(VIDEO_PRESETS)(`${check.name} $id`, (preset) => {
      expectRow({
        presetId: preset.id,
        capability: check.name,
        violations: check.run(preset, snapshot),
      })
    })
  }
})

describe('image catalog contract', () => {
  for (const check of IMAGE_CONTRACT_CHECKS) {
    it.each(IMAGE_PRESETS)(`${check.name} $id`, (preset) => {
      expectRow({
        presetId: preset.id,
        capability: check.name,
        violations: check.run(preset, snapshot),
      })
    })
  }
})
