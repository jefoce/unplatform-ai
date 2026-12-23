import { describe, expect, it } from 'vitest'

import {
  assertFastBuildMatches,
  assertNoE2eEnv,
  assertNoFastMarker,
  E2E_FAST_MARKER as GUARD_MARKER,
  fastRecord,
} from '../scripts/lib/e2e-guard.mjs'
import { E2E_FAST_MARKER, fastTiming } from '../src/core/fast-timing-gate'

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

  it('refuses the tool run hold and failure env', () => {
    for (const name of [
      'E2E_TOOL_RUN_HOLD_MS',
      'E2E_TOOL_FAIL',
      'E2E_MODEL_DOWNLOAD',
      'E2E_CAN_CHOOSE_FILES',
    ]) {
      expect(() => {
        assertNoE2eEnv({ [name]: '1' })
      }).toThrow(name)
    }
  })

  it('refuses the media delay and frame hold env', () => {
    for (const name of ['E2E_SLOW_MEDIA_MS', 'E2E_TOOL_FRAME_HOLD_MS']) {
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
  it('records a fast build as client fast', () => {
    const record = fastRecord({ ...BUILD_E2E, E2E_FAST: '1', NEXT_PUBLIC_E2E_TIME_SCALE: '6' })

    expect(record.clientFast).toBe(true)
    expect(record.serverFast).toBe(true)
    expect(record.timeScale).toBe('6')
  })

  it('records a release build as not client fast', () => {
    const record = fastRecord({})

    expect(record.clientFast).toBe(false)
    expect(record.serverFast).toBe(false)
  })

  it('accepts a matching record', () => {
    expect(() => {
      assertFastBuildMatches({ clientFast: true, timeScale: '6' }, true, 6)
    }).not.toThrow()
  })

  it('fails when the built client differs from the run setting', () => {
    expect(() => {
      assertFastBuildMatches({ clientFast: false, timeScale: '6' }, true, 6)
    }).toThrow('E2E_FAST')
  })

  it('fails when the build time scale differs from the run', () => {
    expect(() => {
      assertFastBuildMatches({ clientFast: true, timeScale: '6' }, true, 10)
    }).toThrow('time scale')
  })

  it('fails when the record is missing', () => {
    expect(() => {
      assertFastBuildMatches(null, false, 1)
    }).toThrow('.next/e2e-fast.json')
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
