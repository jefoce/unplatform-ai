import { describe, expect, it } from 'vitest'

import { retryLogLine } from './e2e/lib/retry-log.mjs'

describe('retryLogLine', () => {
  it('names the exact error next to the case', () => {
    const error = new Error('Timed out waiting for the references tab')
    const line = retryLogLine('folder-tile/preview-count', error)

    expect(line).toContain('folder-tile/preview-count')
    expect(line).toContain('Timed out waiting for the references tab')
  })

  it('names the first stack frame of the error', () => {
    const error = new Error('CDP timeout: Runtime.evaluate')
    const line = retryLogLine('feed/row', error)

    expect(line).toContain('e2e-retry-log.test.ts')
  })

  it('falls back to the string form of a thrown non-Error', () => {
    const line = retryLogLine('feed/row', 'boom')

    expect(line).toContain('boom')
  })
})
