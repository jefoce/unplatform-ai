import { describe, expect, it } from 'vitest'

import { MASK_TRANSPORTS, maskTransportFor } from '@/core/mask/transport'

describe('mask transport contract', () => {
  it('lists the three transports', () => {
    expect(MASK_TRANSPORTS).toEqual(['native-areas', 'native-union', 'guide'])
  })

  it('chooses native-areas when the model supports per-area masks', () => {
    expect(
      maskTransportFor({ maskMax: 4, maskPrompts: true, hasMasksV2Feature: true, areaCount: 2 }),
    ).toBe('native-areas')
  })

  it('chooses native-union when the model declares fewer masks', () => {
    expect(maskTransportFor({ maskMax: 1, areaCount: 2 })).toBe('native-union')
  })

  it('keeps the API preset transport', () => {
    expect(maskTransportFor({ apiTransport: 'native-union', areaCount: 2 })).toBe('native-union')
  })

  it('chooses guide without mask support', () => {
    expect(maskTransportFor({ areaCount: 2 })).toBe('guide')
  })
})
