import { describe, expect, it } from 'vitest'

import { canCancelRun, RUN_CANCEL_KINDS } from '../src/core/submit-state'

const API_KINDS = RUN_CANCEL_KINDS.filter((kind) => {
  return kind !== 'tool'
})

describe('canCancelRun for paid API runs', () => {
  it.each(API_KINDS)('cancels a %s run only while grace remains', (kind) => {
    expect(canCancelRun({ kind, provider: 'openrouter', graceMs: 5000 })).toBe(true)
    expect(canCancelRun({ kind, provider: 'openrouter', graceMs: 0 })).toBe(false)
  })

  it('refuses a paid run once the grace window closed', () => {
    expect(canCancelRun({ kind: 'mask', provider: 'openrouter', graceMs: 0 })).toBe(false)
  })
})

describe('canCancelRun for local runs', () => {
  it('keeps cancel for a local tool after grace', () => {
    expect(canCancelRun({ kind: 'tool', provider: 'openrouter', graceMs: 0 })).toBe(true)
  })

  it('keeps cancel for a custom video job after grace', () => {
    expect(canCancelRun({ kind: 'video', provider: 'custom', graceMs: 0 })).toBe(true)
  })

  it('drops an image or mask edit after grace even on a custom endpoint', () => {
    expect(canCancelRun({ kind: 'image', provider: 'custom', graceMs: 0 })).toBe(false)
    expect(canCancelRun({ kind: 'mask', provider: 'custom', graceMs: 0 })).toBe(false)
  })
})
