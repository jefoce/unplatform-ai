import { describe, expect, it } from 'vitest'

import { clickWhenReady } from './e2e/lib/dom.mjs'

interface WaitCall {
  source: string
  timeoutMs: number
  message: string
}

describe('clickWhenReady', () => {
  it('waits on one guarded click expression', async () => {
    let call: WaitCall = { source: '', timeoutMs: 0, message: '' }

    const driver = {
      async waitFor(source: string, timeoutMs: number, message: string): Promise<boolean> {
        call = { source, timeoutMs, message }

        return true
      },
    }

    await clickWhenReady(driver, '[data-target]', 1234)

    expect(call.source).toContain('document.querySelector("[data-target]")')
    expect(call.source).toContain('element === null')
    expect(call.source).toContain('element.click()')
    expect(call.timeoutMs).toBe(1234)
    expect(call.message).toContain('[data-target]')
  })
})
