import { describe, expect, it } from 'vitest'

import { attachedVersionIdOf } from '@/features/history/list/can-open'
import type { ImageGridItem } from '@/lib/feed/output-items'

import { imageItem } from './helpers/image-details-fixture'

const MASK_ID = '55555555-5555-4555-8555-555555555555'
const SOURCE_ID = '66666666-6666-4666-8666-666666666666'
const BASE_ID = '77777777-7777-4777-8777-777777777777'

function maskCard(status: ImageGridItem['source']['status']): ImageGridItem {
  const base = imageItem()

  return {
    ...base,
    recordId: MASK_ID,
    status,
    source: {
      ...base.source,
      status,
      attachedTo: { recordId: SOURCE_ID, versionId: BASE_ID },
    },
  }
}

describe('attached mask card open target', () => {
  it('selects the running version by its mask record id', () => {
    expect(attachedVersionIdOf(maskCard('saving'))).toBe(MASK_ID)
  })

  it('opens a finished card at the source base version', () => {
    expect(attachedVersionIdOf(maskCard('completed'))).toBe(BASE_ID)
  })
})
