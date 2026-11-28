import { describe, expect, it } from 'vitest'

import { toolTargetVersionIdOf } from '@/features/tools/use-tool-mode'

import { imageItem } from './helpers/image-details-fixture'

function itemWithCover() {
  const item = imageItem()

  item.source.edits = { count: 1, coverId: 'cover-one' }

  return item
}

describe('tool target version', () => {
  it('prefers the viewed version over the cover', () => {
    const item = itemWithCover()

    const versionId = toolTargetVersionIdOf(item, {
      recordId: item.recordId,
      versionId: 'viewed-one',
    })

    expect(versionId).toBe('viewed-one')
  })

  it('falls back to the cover without a viewed version', () => {
    const item = itemWithCover()

    expect(toolTargetVersionIdOf(item, null)).toBe('cover-one')
  })

  it('ignores a viewed version from another record', () => {
    const item = itemWithCover()

    const versionId = toolTargetVersionIdOf(item, {
      recordId: 'other-record',
      versionId: 'viewed-one',
    })

    expect(versionId).toBe('cover-one')
  })
})
