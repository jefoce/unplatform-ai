import { describe, expect, it } from 'vitest'

import { selectRunWidths } from './lib/widths.mjs'

describe('selectRunWidths', () => {
  it('keeps every requested width without a case filter', () => {
    const selected = selectRunWidths({
      runWidths: [1440, 2560],
      cases: [{ widths: [1440] }, { widths: [1440, 2560] }],
      hasCaseFilter: false,
    })

    expect(selected).toEqual([1440, 2560])
  })

  it('skips a width with no selected case', () => {
    const selected = selectRunWidths({
      runWidths: [1440, 2560],
      cases: [{ widths: [1440] }],
      hasCaseFilter: true,
    })

    expect(selected).toEqual([1440])
  })

  it('throws when no selected case runs at any width', () => {
    expect(() => {
      return selectRunWidths({
        runWidths: [2560],
        cases: [{ widths: [1440] }],
        hasCaseFilter: true,
      })
    }).toThrow('No selected case runs at any width')
  })
})
