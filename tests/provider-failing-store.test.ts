import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PROVIDER_FAILING_WINDOW_MS } from '@/core/constants'
import type { ErrorKind } from '@/core/provider-errors/types'
import {
  providerFailingReason,
  recordModelSubmitFailure,
  recordModelSubmitSuccess,
  resetProviderFailingStore,
  useProviderFailingStore,
} from '@/features/generator/model/provider-failing-store'

const MODEL = 'gemini-omni-1.2-flash'
const OTHER = 'wan-3.0'
const START = Date.parse('2026-12-20T10:00:00.000Z')

function outcomesFor(modelId: string) {
  return useProviderFailingStore.getState().outcomes[modelId]
}

function fail(
  reason = 'Google rejected the request (project storage is off)',
  kind: ErrorKind = 'provider',
) {
  recordModelSubmitFailure({ modelId: MODEL, kind, reason })
}

function failAt(at: number, reason: string) {
  vi.setSystemTime(at)
  fail(reason)
}

function reasonNow(now = Date.now()): string | null {
  return providerFailingReason(outcomesFor(MODEL), now)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(START)
  resetProviderFailingStore()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('provider failing state machine', () => {
  it('warns after two provider failures within the hour', () => {
    fail('missing key')
    expect(reasonNow()).toBeNull()

    fail('project storage is off')
    expect(reasonNow()).toBe('project storage is off')
  })

  it('clears on success and keeps one later failure silent', () => {
    fail('first')
    fail('second')
    expect(reasonNow()).toBe('second')

    recordModelSubmitSuccess(MODEL)
    expect(reasonNow()).toBeNull()

    fail('third')
    expect(reasonNow()).toBeNull()
  })

  it('does not warn when either failure has a non-provider kind', () => {
    fail('provider first')
    fail('input second', 'input')
    expect(reasonNow()).toBeNull()

    fail('provider third')
    expect(reasonNow()).toBeNull()

    fail('provider fourth')
    expect(reasonNow()).toBe('provider fourth')
  })

  it('does not warn when failures are more than an hour apart', () => {
    failAt(START, 'first')
    failAt(START + PROVIDER_FAILING_WINDOW_MS + 1, 'second')

    expect(reasonNow()).toBeNull()
  })

  it('does not warn at exactly the hour boundary', () => {
    failAt(START, 'first')
    failAt(START + 1000, 'second')

    expect(reasonNow(START + PROVIDER_FAILING_WINDOW_MS - 1)).toBe('second')
    expect(reasonNow(START + PROVIDER_FAILING_WINDOW_MS)).toBeNull()
  })

  it('clears after an hour without a new submit', () => {
    failAt(START, 'first')
    failAt(START + 1000, 'second')

    expect(reasonNow(START + PROVIDER_FAILING_WINDOW_MS - 1)).toBe('second')
    expect(reasonNow(START + PROVIDER_FAILING_WINDOW_MS)).toBeNull()
  })

  it('leaves another model untouched', () => {
    fail('omni first')
    fail('omni second')
    recordModelSubmitFailure({ modelId: OTHER, kind: 'provider', reason: 'other first' })

    expect(reasonNow()).toBe('omni second')
    expect(providerFailingReason(outcomesFor(OTHER), Date.now())).toBeNull()
  })

  it('treats a model without client history as not warning', () => {
    expect(providerFailingReason(undefined, Date.now())).toBeNull()
    expect(providerFailingReason([], Date.now())).toBeNull()
  })
})
