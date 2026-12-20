import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PROVIDER_FAILING_WINDOW_MS } from '@/core/constants'
import {
  providerFailingReason,
  resetProviderFailingStore,
  useProviderFailingStore,
} from '@/features/generator/model/provider-failing-store'
import { recordImageOutcome, recordVideoOutcome } from '@/features/history/status/record-outcomes'

import { record } from './helpers/history'
import { imageItem } from './helpers/image-details-fixture'

const MODEL = 'gemini-omni-1.2-flash'

const STORAGE_OFF =
  'Storage is off for this project. Visit www.aistudio.google.com/logs to update storage settings or contact your project admin'

const START = Date.parse('2026-12-20T10:00:00.000Z')

function videoFailure(id: string) {
  const base = record(id, { status: 'failed', error: STORAGE_OFF })

  return {
    ...base,
    input: { ...base.input, presetId: MODEL },
    preset: { id: MODEL, title: 'Gemini Omni 1.2 Flash', slug: MODEL },
  }
}

function warningFor(modelId: string): string | null {
  return providerFailingReason(useProviderFailingStore.getState().outcomes[modelId], Date.now())
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(START)
  resetProviderFailingStore()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('record outcome tracking', () => {
  it('warns after two failed Gemini video records within the hour', () => {
    recordVideoOutcome(videoFailure('one'))
    expect(warningFor(MODEL)).toBeNull()

    recordVideoOutcome(videoFailure('two'))
    expect(warningFor(MODEL)).toBe('Google rejected the request (project storage is off)')
  })

  it('clears on a completed video record', () => {
    recordVideoOutcome(videoFailure('one'))
    recordVideoOutcome(videoFailure('two'))

    const completed = videoFailure('three')

    recordVideoOutcome({ ...completed, status: 'completed', error: undefined })

    expect(warningFor(MODEL)).toBeNull()
  })

  it('ignores tool records and other providers', () => {
    for (const id of ['tool-one', 'tool-two']) {
      recordVideoOutcome({
        ...videoFailure(id),
        origin: { kind: 'tool', tool: 'upscale', options: {} },
      })
    }

    expect(warningFor(MODEL)).toBeNull()

    for (const id of ['custom-one', 'custom-two']) {
      recordVideoOutcome({ ...videoFailure(id), provider: 'custom' })
    }

    expect(warningFor(MODEL)).toBeNull()
  })

  it('ignores image tool runs and records image provider failures', () => {
    const base = imageItem({ presetId: 'gemini-nano-banana-2.1' }).source
    const raw = 'The image request hit a timeout'

    const failed = {
      ...base,
      status: 'failed' as const,
      error: raw,
      outputs: base.outputs.map((output) => {
        return { ...output, status: 'failed' as const, error: raw }
      }),
    }

    recordImageOutcome({ ...failed, attachedTo: { recordId: 'a', versionId: 'b' } })
    expect(useProviderFailingStore.getState().outcomes['gemini-nano-banana-2.1']).toBeUndefined()

    recordImageOutcome(failed)
    recordImageOutcome(failed)
    expect(warningFor('gemini-nano-banana-2.1')).toBe('The model took too long to respond.')
  })

  it('expires after the window', () => {
    recordVideoOutcome(videoFailure('one'))
    vi.setSystemTime(START + PROVIDER_FAILING_WINDOW_MS + 1)
    recordVideoOutcome(videoFailure('two'))

    expect(warningFor(MODEL)).toBeNull()
  })
})
