import { describe, expect, it } from 'vitest'

import { auditSnapshot } from './e2e/cases/a11y-sweep.mjs'

interface NodeSnapshot {
  label: string
  isDisabled: boolean
  hasReason: boolean
  isIconOnly: boolean
  hasAccessibleName: boolean
}

function node(overrides: Partial<NodeSnapshot> = {}): NodeSnapshot {
  return {
    label: 'Control',
    isDisabled: false,
    hasReason: false,
    isIconOnly: false,
    hasAccessibleName: true,
    ...overrides,
  }
}

describe('auditSnapshot', () => {
  it('accepts a plain enabled button', () => {
    expect(auditSnapshot([node()])).toEqual([])
  })

  it('flags a disabled control without a reason', () => {
    expect(auditSnapshot([node({ isDisabled: true })])).toEqual([
      'Control is disabled without a reason',
    ])
  })

  it('accepts a disabled control with a reason', () => {
    expect(auditSnapshot([node({ isDisabled: true, hasReason: true })])).toEqual([])
  })

  it('flags an icon-only button without a name', () => {
    expect(auditSnapshot([node({ isIconOnly: true, hasAccessibleName: false })])).toEqual([
      'Control has no accessible name',
    ])
  })

  it('accepts an icon-only button with a name', () => {
    expect(auditSnapshot([node({ isIconOnly: true })])).toEqual([])
  })
})
