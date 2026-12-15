import { describe, expect, it } from 'vitest'

import sharp, { SHARP_CONCURRENCY } from '@/server/media/sharp'
import { ENGINE_THREAD_CAP } from '@/server/tools/onnx/execution-providers.mjs'

describe('sharp concurrency', () => {
  it('stays within the shared engine thread cap', () => {
    expect(SHARP_CONCURRENCY).toBeGreaterThan(0)
    expect(SHARP_CONCURRENCY).toBeLessThanOrEqual(ENGINE_THREAD_CAP)
    expect(sharp.concurrency()).toBe(SHARP_CONCURRENCY)
  })
})
