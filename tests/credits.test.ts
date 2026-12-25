import { beforeEach, describe, expect, it, vi } from 'vitest'

const listGenerations = vi.hoisted(() => {
  return vi.fn()
})

const listImages = vi.hoisted(() => {
  return vi.fn()
})

const listTools = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('@/server/providers/registry', () => {
  return {
    getVideoProvider: () => {
      return {
        getAccount: async () => {
          return {
            balance: null,
            keyLimitRemaining: null,
            keyLimit: null,
            keyExpiresAt: null,
            usageDaily: null,
            usageMonthly: null,
            source: 'mock',
            fetchedAt: '2026-01-01T00:00:00.000Z',
            isReachable: true,
            isKeyRefused: false,
            error: null,
          }
        },
      }
    },
  }
})

vi.mock('@/server/repos/generations', () => {
  return { listGenerations }
})

vi.mock('@/server/repos/images', () => {
  return { listImages }
})

vi.mock('@/server/repos/tools', () => {
  return { listTools }
})

const { getCredits } = await import('@/server/services/credits')

interface Costed {
  cost: { actualUsd: number | null; priceSource?: string }
}

interface PricedTool {
  engine: 'builtin' | 'custom'
  status: string
  cost: { estimatedUsd: number; actualUsd: number | null; priceSource?: string }
}

function recordWithCost(actualUsd: number | null): Costed {
  return { cost: { actualUsd } }
}

function toolWithCost(params: PricedTool): PricedTool {
  return params
}

beforeEach(() => {
  listGenerations.mockReset()
  listImages.mockReset()
  listTools.mockReset()
  listTools.mockResolvedValue([])
})

describe('local spend', () => {
  it('adds one video and one image actual cost', async () => {
    listGenerations.mockResolvedValue([recordWithCost(0.3)])
    listImages.mockResolvedValue([recordWithCost(0.2)])

    const credits = await getCredits()

    expect(credits.localSpent).toBeCloseTo(0.5)
  })

  it('skips records with no reported cost and counts them', async () => {
    listGenerations.mockResolvedValue([recordWithCost(null)])
    listImages.mockResolvedValue([recordWithCost(0.2)])

    const credits = await getCredits()

    expect(credits.localSpent).toBeCloseTo(0.2)
    expect(credits.localSpentUnknown).toBe(1)
  })

  it('sums known actuals and counts every unknown run', async () => {
    listGenerations.mockResolvedValue([recordWithCost(0.3), recordWithCost(null)])
    listImages.mockResolvedValue([recordWithCost(0.2), recordWithCost(null), recordWithCost(null)])

    const credits = await getCredits()

    expect(credits.localSpent).toBeCloseTo(0.5)
    expect(credits.localSpentUnknown).toBe(3)
  })

  it('counts a failed custom tool that reported a charge and floors an unknown one', async () => {
    listGenerations.mockResolvedValue([])
    listImages.mockResolvedValue([])

    listTools.mockResolvedValue([
      toolWithCost({
        engine: 'custom',
        status: 'completed',
        cost: { estimatedUsd: 0.1, actualUsd: 0.12 },
      }),
      toolWithCost({
        engine: 'custom',
        status: 'completed',
        cost: { estimatedUsd: 0.1, actualUsd: null },
      }),
      toolWithCost({
        engine: 'custom',
        status: 'failed',
        cost: { estimatedUsd: 0.1, actualUsd: 0.5 },
      }),
      toolWithCost({
        engine: 'builtin',
        status: 'completed',
        cost: { estimatedUsd: 0, actualUsd: 0.5 },
      }),
      toolWithCost({
        engine: 'custom',
        status: 'completed',
        cost: { estimatedUsd: 0, actualUsd: null },
      }),
    ])

    const credits = await getCredits()

    expect(credits.localSpent).toBeCloseTo(0.62)
    expect(credits.localSpentUnknown).toBe(1)
  })

  it('ignores local runs in spend and unknown counts', async () => {
    listGenerations.mockResolvedValue([
      { cost: { actualUsd: null, priceSource: 'local' } },
      { cost: { actualUsd: 0, priceSource: 'local' } },
    ])

    listImages.mockResolvedValue([])

    listTools.mockResolvedValue([
      toolWithCost({
        engine: 'builtin',
        status: 'completed',
        cost: { estimatedUsd: 0, actualUsd: null, priceSource: 'local' },
      }),
      toolWithCost({
        engine: 'custom',
        status: 'completed',
        cost: { estimatedUsd: 0, actualUsd: null, priceSource: 'local' },
      }),
    ])

    const credits = await getCredits()

    expect(credits.localSpent).toBe(0)
    expect(credits.localSpentUnknown).toBe(0)
  })
})
