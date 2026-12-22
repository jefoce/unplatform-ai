import { describe, expect, it } from 'vitest'

import {
  matchesCaseFilters,
  parseCaseFilters,
  parsePart,
  parseRepeat,
  selectSoloForPart,
} from './e2e/lib/selection.mjs'

describe('case filter list', () => {
  it('treats an absent filter as all cases', () => {
    expect(parseCaseFilters(undefined)).toBeNull()
  })

  it('splits comma separated substrings and trims them', () => {
    expect(parseCaseFilters('hover, mask ,tool-mode')).toEqual(['hover', 'mask', 'tool-mode'])
  })

  it('matches a case name containing any filter', () => {
    expect(matchesCaseFilters('mask/blending-settings', ['hover', 'blending'])).toBe(true)
    expect(matchesCaseFilters('mask/blending-settings', ['hover', 'tool-mode'])).toBe(false)
    expect(matchesCaseFilters('mask/blending-settings', null)).toBe(true)
  })
})

describe('repeat flag', () => {
  it('defaults to one run', () => {
    expect(parseRepeat(undefined)).toBe(1)
    expect(parseRepeat('')).toBe(1)
  })

  it('accepts a positive integer', () => {
    expect(parseRepeat('3')).toBe(3)
  })

  it('rejects zero, negative and non-integer values', () => {
    expect(() => {
      return parseRepeat('0')
    }).toThrow('Bad --repeat: 0')

    expect(() => {
      return parseRepeat('-2')
    }).toThrow('Bad --repeat: -2')

    expect(() => {
      return parseRepeat('2.5')
    }).toThrow('Bad --repeat: 2.5')
  })
})

describe('part flag', () => {
  it('treats an absent part as the whole run', () => {
    expect(parsePart(undefined)).toBeNull()
  })

  it('parses a one-based part into a zero-based index', () => {
    expect(parsePart('1/4')).toEqual({ index: 0, count: 4 })
    expect(parsePart('4/4')).toEqual({ index: 3, count: 4 })
  })

  it('rejects malformed and out of range parts', () => {
    for (const raw of ['4', '0/4', '5/4', '1/0', 'x/y']) {
      expect(() => {
        return parsePart(raw)
      }).toThrow(`Bad --part: ${raw}`)
    }
  })
})

describe('selectSoloForPart', () => {
  const entries = [{ file: 'a.mjs', name: 'a' }]

  it('keeps solo tracing cases in the first part only', () => {
    expect(selectSoloForPart({ entries, part: null })).toBe(entries)
    expect(selectSoloForPart({ entries, part: { index: 0, count: 4 } })).toBe(entries)
    expect(selectSoloForPart({ entries, part: { index: 1, count: 4 } })).toEqual([])
    expect(selectSoloForPart({ entries, part: { index: 3, count: 4 } })).toEqual([])
  })
})
