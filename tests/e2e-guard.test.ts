import { describe, expect, it } from 'vitest'

import {
  assertFastBuildMatches,
  assertNoE2eEnv,
  assertNoFastMarker,
  E2E_FAST_MARKER as GUARD_MARKER,
  fastRecord,
} from '../scripts/lib/e2e-guard.mjs'
import { E2E_FAST_MARKER, fastTiming } from '../src/core/constants'

const BUILD_E2E = { NEXT_PUBLIC_E2E_FAST: '1', NEXT_PUBLIC_E2E_BUILD: '1' }

describe('e2e release guard', () => {
  it('keeps the guard marker in step with the app constant', () => {
    expect(GUARD_MARKER).toBe(E2E_FAST_MARKER)
  })

  it('accepts a clean release env', () => {
    expect(() => {
      assertNoE2eEnv({ PATH: '/bin' })
    }).not.toThrow()
  })

  it('fails on each e2e flag', () => {
    for (const name of ['NEXT_PUBLIC_E2E_FAST', 'NEXT_PUBLIC_E2E_BUILD', 'E2E', 'E2E_FAST']) {
      expect(() => {
        assertNoE2eEnv({ [name]: '1' })
      }).toThrow(name)
    }
  })

  it('fails on any mock provider', () => {
    expect(() => {
      assertNoE2eEnv({ OPENROUTER_MOCK: '1' })
    }).toThrow('OPENROUTER_MOCK')

    expect(() => {
      assertNoE2eEnv({ CUSTOM_MOCK: '' })
    }).toThrow('CUSTOM_MOCK')
  })

  it('accepts built files without the marker', () => {
    expect(() => {
      assertNoFastMarker([{ file: 'a.js', text: 'console.log(1)' }])
    }).not.toThrow()
  })

  it('names every file that carries the marker', () => {
    const entries = [
      { file: '.next/static/a.js', text: E2E_FAST_MARKER },
      { file: '.next/server/b.js', text: `x${E2E_FAST_MARKER}` },
    ]

    for (const entry of entries) {
      expect(() => {
        assertNoFastMarker(entries)
      }).toThrow(entry.file)
    }
  })
})

describe('fast build record', () => {
  it('fails when the record is missing', () => {
    expect(() => {
      assertFastBuildMatches(null, false)
    }).toThrow('.next/e2e-fast.json')
  })

  it('fails when the recorded setting differs', () => {
    expect(() => {
      assertFastBuildMatches({ serverFast: true }, false)
    }).toThrow('E2E_FAST')
  })

  it('accepts a matching record', () => {
    expect(() => {
      assertFastBuildMatches({ serverFast: false }, false)
    }).not.toThrow()
  })

  it('records the build E2E_FAST value', () => {
    expect(fastRecord({ E2E_FAST: '1' }).serverFast).toBe(true)

    expect(fastRecord({}).serverFast).toBe(false)
  })
})

describe('fastTiming build gate', () => {
  it('returns the fast value with both build flags', () => {
    expect(fastTiming({ name: 'SUBMIT_GRACE', normal: 10_000, fast: 1_000, env: BUILD_E2E })).toBe(
      1_000,
    )
  })

  it('returns the normal value with only one build flag', () => {
    const fastOnly = { NEXT_PUBLIC_E2E_FAST: '1' }
    const buildOnly = { NEXT_PUBLIC_E2E_BUILD: '1' }

    expect(fastTiming({ name: 'SUBMIT_GRACE', normal: 10_000, fast: 1_000, env: fastOnly })).toBe(
      10_000,
    )

    expect(fastTiming({ name: 'SUBMIT_GRACE', normal: 10_000, fast: 1_000, env: buildOnly })).toBe(
      10_000,
    )
  })
})
