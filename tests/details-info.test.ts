import { describe, expect, it } from 'vitest'

import { costInfo, imageCostInfo, imageSettingChips } from '@/features/history/details/details-info'
import { ZERO_IMAGE_COST } from '@/server/jobs/tool-item-build'

import type { GenerationRecord } from '../src/core/schemas/generation-record'
import { record } from './helpers/history'
import { imageItem } from './helpers/image-details-fixture'

function videoRecord(cost: Partial<GenerationRecord['cost']>): GenerationRecord {
  const base = record('cost-case')

  return { ...base, cost: { ...base.cost, ...cost } }
}

describe('video cost text', () => {
  it('shows Not billed for a completed zero actual', () => {
    const info = costInfo(videoRecord({ actualUsd: 0 }))

    expect(info.text).toBe('Not billed')
    expect(info.note).toBe('')
  })

  it('shows Unknown when the source is unknown and no actual was reported', () => {
    const info = costInfo(videoRecord({ actualUsd: null, priceSource: 'unknown' }))

    expect(info.text).toBe('Unknown')
    expect(info.note).toBe('Price not reported')
  })
})

describe('image cost text', () => {
  it('shows Not billed for a completed zero actual', () => {
    const info = imageCostInfo(imageItem({ actualUsd: 0 }))

    expect(info.text).toBe('Not billed')
    expect(info.note).toBe('')
  })

  it('shows Unknown when the source is unknown and no actual was reported', () => {
    const info = imageCostInfo(imageItem({ actualUsd: null, priceSource: 'unknown' }))

    expect(info.text).toBe('Unknown')
    expect(info.note).toBe('Price not reported')
  })

  it('shows Free for a builtin tool-run image', () => {
    const item = imageItem({ estimatedUsd: 0, actualUsd: 0 })
    const toolItem = { ...item, source: { ...item.source, cost: { ...ZERO_IMAGE_COST } } }

    expect(toolItem.source.cost).toEqual(ZERO_IMAGE_COST)
    expect(imageCostInfo(toolItem).text).toBe('Free')
  })
})

describe('image setting chips', () => {
  it('reduces a stored pixel aspect in the fallback chips', () => {
    const input = {
      ...imageItem().source.input,
      presetId: 'removed-preset',
      aspectRatio: '1280:1280',
    }

    const aspect = imageSettingChips(input).find((chip) => {
      return chip.kind === 'aspect'
    })

    expect(aspect?.label).toBe('1:1')
  })
})
