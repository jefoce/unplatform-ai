import { describe, expect, it } from 'vitest'

import { estimateMlxMemoryBytes } from '@/core/mlx/memory'

const GB = 1_000_000_000

/** What MLX keeps for reuse. macOS counts it, and the peaks below do not. */
const KEPT_GB = 2

/** Measured on an M4 Max with the 4-bit files: base, size of the files, side, peak in GB. */
const PEAKS: readonly (readonly [string, number, number, number])[] = [
  ['black-forest-labs/FLUX-3-image-klein', 5.33, 1024, 6.3],
  ['Tongyi-MAI/Z-Image-Turbo', 5.9, 1024, 6.6],
  ['baidu/ERNIE-Image-Turbo', 6.63, 1024, 8.3],
  ['krea/Krea-2-Turbo', 15.78, 512, 23.6],
  ['krea/Krea-2-Turbo', 15.78, 2048, 23.6],
  ['black-forest-labs/FLUX.1-dev', 9.62, 512, 13.3],
  ['black-forest-labs/FLUX.1-dev', 9.62, 1024, 21.8],
  ['OpenMOSS-Team/MOSS-Image-SFT', 7.47, 512, 10.3],
  ['OpenMOSS-Team/MOSS-Image-SFT', 7.47, 1024, 14.9],
  ['OpenMOSS-Team/MOSS-Image-SFT', 7.47, 2048, 37.6],
  ['Qwen/Qwen-Image-2.1-Turbo', 9.96, 1024, 15.8],
  ['Qwen/Qwen-Image-2.1-Turbo', 9.96, 2048, 19],
  ['ideogram-ai/ideogram-4.6-dev', 10.72, 512, 20.9],
  ['ideogram-ai/ideogram-4.6-dev', 10.72, 1024, 20.7],
  ['ideogram-ai/ideogram-4.6-dev', 10.72, 2048, 58.1],
]

describe('mlx memory of image models', () => {
  it.each(PEAKS)('warns in time for %s, %f GB of files, at %i px', (base, files, side, peak) => {
    const estimate = estimateMlxMemoryBytes({
      kind: 'image',
      base,
      weightsBytes: files * GB,
      width: side,
      height: side,
      seconds: null,
      hasReferences: false,
      adapterBytes: 0,
      decoder: null,
      isEnlarged: false,
      isH3: false,
      isStreamed: false,
    })

    const needed = peak + KEPT_GB

    // Too low means swap without a warning. Too high means a warning for nothing.
    expect(estimate / GB).toBeGreaterThan(needed * 0.95)
    expect(estimate / GB).toBeLessThan(needed * 1.2)
  })
})
