import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as BlurDepthModule from '@/server/tools/blur-background/depth'
import { loadMaskDepth } from '@/server/tools/depth/mask-depth'

const mocks = vi.hoisted(() => {
  return {
    depthAvailability: vi.fn(),
    createDepthSetup: vi.fn(),
  }
})

vi.mock('@/server/tools/blur-background/depth', () => {
  return {
    depthAvailability: mocks.depthAvailability,
    createDepthSetup: mocks.createDepthSetup,
  }
})

const IMAGE = {
  data: Buffer.alloc(16),
  width: 2,
  height: 2,
}

type DepthAvailability = Awaited<ReturnType<typeof BlurDepthModule.depthAvailability>>

beforeEach(() => {
  mocks.depthAvailability.mockReset()
  mocks.createDepthSetup.mockReset()
})

describe('mask depth availability', () => {
  it('returns unavailable without creating a setup when Depth is not installed', async () => {
    const unavailable: DepthAvailability = { enabled: false, reason: 'not installed' }

    mocks.depthAvailability.mockResolvedValue(unavailable)

    const result = await loadMaskDepth(IMAGE)

    expect(result).toEqual({ depth: null, state: 'unavailable' })
    expect(mocks.createDepthSetup).not.toHaveBeenCalled()
  })

  it('skips the depth guard without failing when the executor throws', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const available: DepthAvailability = { enabled: true, reason: null }

    mocks.depthAvailability.mockResolvedValue(available)
    mocks.createDepthSetup.mockRejectedValue(new Error('depth pack failed'))

    try {
      const result = await loadMaskDepth(IMAGE)

      expect(result).toEqual({ depth: null, state: 'skipped' })
      expect(warn).toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })
})
