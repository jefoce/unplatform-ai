import { afterEach, describe, expect, it } from 'vitest'

import { e2eHoldMs } from '@/server/jobs/tool-run-local'

const PREVIOUS_E2E = process.env.E2E
const PREVIOUS_HOLD = process.env.E2E_TOOL_RUN_HOLD_MS

function restore(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name]

    return
  }

  process.env[name] = value
}

afterEach(() => {
  restore('E2E', PREVIOUS_E2E)
  restore('E2E_TOOL_RUN_HOLD_MS', PREVIOUS_HOLD)
})

describe('e2e tool run hold', () => {
  it('ignores the hold in a release build', () => {
    delete process.env.E2E

    process.env.E2E_TOOL_RUN_HOLD_MS = '7000'

    expect(e2eHoldMs()).toBe(0)
  })

  it('honours the hold under e2e', () => {
    process.env.E2E = '1'

    process.env.E2E_TOOL_RUN_HOLD_MS = '7000'

    expect(e2eHoldMs()).toBe(7000)
  })
})
