import { describe, expect, it } from 'vitest'

import { BUILTIN_MODELS } from '../src/core/models/builtin-models'

const NON_COMMERCIAL_LICENSE = /bria-rmbg|non-?commercial|(^|-)nc(-|$)/i

describe('built-in model licenses', () => {
  it('ships no non-commercial model', () => {
    const offenders = BUILTIN_MODELS.filter((model) => {
      return NON_COMMERCIAL_LICENSE.test(model.license)
    })

    expect(offenders).toEqual([])
  })
})
