import { describe, expect, it } from 'vitest'

import { proofPhase } from './e2e/lib/dom.mjs'

describe('proofPhase', () => {
  it('writes after proofs on normal and after runs', () => {
    expect(proofPhase(['node', 'run.mjs'])).toBe('after')
    expect(proofPhase(['node', 'run.mjs', '--proof-after'])).toBe('after')
  })

  it('writes before proofs only when the before flag is explicit', () => {
    expect(proofPhase(['node', 'run.mjs', '--proof-before'])).toBe('before')
  })
})
