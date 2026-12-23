import { describe, expect, it } from 'vitest'

import { fastTiming } from '../src/core/fast-timing-gate'

const MOCK_E2E = { E2E: '1', E2E_FAST: '1', OPENROUTER_MOCK: '1' }
const BUILD_E2E = { NEXT_PUBLIC_E2E_FAST: '1', NEXT_PUBLIC_E2E_BUILD: '1' }

describe('fastTiming', () => {
  it('returns the normal value without env', () => {
    const env = {}

    expect(fastTiming({ name: 'SUBMIT_GRACE', normal: 10_000, fast: 1_000, env })).toBe(10_000)
  })

  it('returns the fast value with the e2e mock gate', () => {
    expect(fastTiming({ name: 'SUBMIT_GRACE', normal: 10_000, fast: 1_000, env: MOCK_E2E })).toBe(
      1_000,
    )
  })

  it('returns the fast value with the build flag', () => {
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

  it('returns the normal value when E2E_FAST is 0', () => {
    const env = { ...BUILD_E2E, E2E_FAST: '0' }

    expect(fastTiming({ name: 'SUBMIT_GRACE', normal: 10_000, fast: 1_000, env })).toBe(10_000)
  })

  it('returns the normal value when E2E_FAST is set without E2E', () => {
    const env = { E2E_FAST: '1', OPENROUTER_MOCK: '1' }

    expect(fastTiming({ name: 'SUBMIT_GRACE', normal: 10_000, fast: 1_000, env })).toBe(10_000)
  })

  it('returns the normal value in a release-like env', () => {
    const env = { NODE_ENV: 'production' }

    expect(fastTiming({ name: 'SUBMIT_GRACE', normal: 10_000, fast: 1_000, env })).toBe(10_000)
  })

  it('lets a per-constant override win', () => {
    const env = { ...MOCK_E2E, E2E_SUBMIT_GRACE_MS: '2500' }

    expect(fastTiming({ name: 'SUBMIT_GRACE', normal: 10_000, fast: 1_000, env })).toBe(2_500)
  })

  it('lets a per-constant override win behind the build flag', () => {
    const env = { ...BUILD_E2E, E2E_SUBMIT_GRACE_MS: '2500' }

    expect(fastTiming({ name: 'SUBMIT_GRACE', normal: 10_000, fast: 1_000, env })).toBe(2_500)
  })

  it('ignores an override outside the mock gate', () => {
    const env = { E2E_SUBMIT_GRACE_MS: '2500' }

    expect(fastTiming({ name: 'SUBMIT_GRACE', normal: 10_000, fast: 1_000, env })).toBe(10_000)
  })
})
