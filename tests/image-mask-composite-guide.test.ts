import { describe, expect, it } from 'vitest'

import type { ImageRecord } from '@/core/schemas/image-record'
import { compositeFor } from '@/server/jobs/image-mask-composite'

function guideRecord(): ImageRecord {
  return {
    input: { maskMode: { transport: 'guide', regions: [] } },
  } as unknown as ImageRecord
}

describe('guide mask composite', () => {
  it('shows the model result as is', async () => {
    const bytes = Buffer.from('guide-result-bytes')

    const result = await compositeFor({
      record: guideRecord(),
      bytes,
      sourceFile: 'never-read.png',
      masks: [],
      featherPx: 0,
    })

    expect(result).toBe(bytes)
  })
})
