import { describe, expect, it } from 'vitest'

import { collectCspViolation } from './e2e/lib/csp-violations.mjs'

const EVAL_EVENT = {
  blockedURI: 'eval',
  violatedDirective: "script-src 'self'",
  sourceFile: 'http://127.0.0.1/app.js',
  lineNumber: 12,
}

describe('csp violation collector', () => {
  it('keeps an eval violation in production', () => {
    expect(collectCspViolation(EVAL_EVENT, true)).toEqual({
      directive: "script-src 'self'",
      blockedURI: 'eval',
      sourceFile: 'http://127.0.0.1/app.js',
      lineNumber: 12,
    })
  })

  it('drops the driver eval violation in development', () => {
    expect(collectCspViolation(EVAL_EVENT, false)).toBeNull()
  })

  it('keeps a non-eval violation at any stage', () => {
    expect(collectCspViolation({ ...EVAL_EVENT, blockedURI: 'inline' }, true)).not.toBeNull()
  })
})
