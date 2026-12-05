import { describe, expect, it } from 'vitest'

import { resolveParentVersion } from '@/core/edits/parent-version'

describe('parent version rule', () => {
  it('prefers the explicit version', () => {
    const parent = resolveParentVersion({
      fromVersionId: 'explicit',
      viewedVersionId: 'viewed',
      coverVersionId: 'cover',
    })

    expect(parent).toBe('explicit')
  })

  it('falls back to the viewed version, then the cover', () => {
    expect(
      resolveParentVersion({
        fromVersionId: null,
        viewedVersionId: 'viewed',
        coverVersionId: 'cover',
      }),
    ).toBe('viewed')

    expect(
      resolveParentVersion({
        fromVersionId: null,
        viewedVersionId: null,
        coverVersionId: 'cover',
      }),
    ).toBe('cover')
  })

  it('is null when the record has no stack', () => {
    expect(
      resolveParentVersion({ fromVersionId: null, viewedVersionId: null, coverVersionId: null }),
    ).toBeNull()
  })

  it('skips an empty explicit id', () => {
    expect(
      resolveParentVersion({ fromVersionId: '', viewedVersionId: null, coverVersionId: 'cover' }),
    ).toBe('cover')
  })
})
