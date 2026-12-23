import { describe, expect, it } from 'vitest'

import { runCostLogLine } from '@/server/jobs/cost-log'

describe('runCostLogLine', () => {
  it('prints actual, estimated, preset and ratio on one line', () => {
    expect(
      runCostLogLine({
        kind: 'video',
        id: 'job-1',
        presetId: 'wan-3.0',
        cost: { estimatedUsd: 0.5, actualUsd: 0.6 },
      }),
    ).toBe('[pricing] video job-1 actual 0.6 estimated 0.5 preset wan-3.0 ratio 1.20x')
  })

  it('prints image lines with the same fields', () => {
    expect(
      runCostLogLine({
        kind: 'image',
        id: 'job-2',
        presetId: 'seedream-5-0-flash',
        cost: { estimatedUsd: 0.25, actualUsd: 0.25 },
      }),
    ).toBe('[pricing] image job-2 actual 0.25 estimated 0.25 preset seedream-5-0-flash ratio 1.00x')
  })

  it('returns null when either cost or the ratio is unavailable', () => {
    expect(
      runCostLogLine({
        kind: 'video',
        id: 'job-3',
        presetId: 'wan-3.0',
        cost: { estimatedUsd: null, actualUsd: 0.5 },
      }),
    ).toBeNull()

    expect(
      runCostLogLine({
        kind: 'image',
        id: 'job-4',
        presetId: 'seedream-5-0-flash',
        cost: { estimatedUsd: 0.25, actualUsd: 0 },
      }),
    ).toBeNull()
  })
})
