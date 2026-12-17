import { describe, expect, it } from 'vitest'

import { formatBootState } from './lib/boot-state.mjs'

const APP_URL = 'http://127.0.0.1:4000/'

function state(overrides = {}) {
  return {
    screen: 'studio',
    readyState: 'complete',
    url: APP_URL,
    origin: 'http://127.0.0.1:4000',
    overlay: null,
    screenText: 'Unplatform AI',
    health: { status: 200, ready: true, demo: true },
    ...overrides,
  }
}

describe('formatBootState', () => {
  it('prints one line with the screen, ready state, url and health', () => {
    expect(formatBootState(state())).toBe(
      'boot screen=studio ready=complete url=http://127.0.0.1:4000/ health=ready=true demo=true text="Unplatform AI"',
    )
  })

  it('names the top overlay and a health failure', () => {
    const line = formatBootState(
      state({
        screen: 'overlay',
        readyState: 'interactive',
        overlay: 'dialog',
        screenText: 'Sign in to continue',
        health: { error: 'Failed to fetch' },
      }),
    )

    expect(line).toBe(
      'boot screen=overlay ready=interactive url=http://127.0.0.1:4000/ health=error:Failed to fetch overlay=dialog text="Sign in to continue"',
    )
  })

  it('prints the session-required screen with no text segment', () => {
    expect(
      formatBootState(
        state({ screen: 'session-required', url: `${APP_URL}session/required`, screenText: null }),
      ),
    ).toBe(
      'boot screen=session-required ready=complete url=http://127.0.0.1:4000/session/required health=ready=true demo=true',
    )
  })

  it('never contains a newline', () => {
    expect(formatBootState(state())).not.toContain('\n')
  })

  it('reports a failed probe', () => {
    expect(formatBootState({ error: 'Runtime.evaluate: context lost' })).toBe(
      'boot probe failed: Runtime.evaluate: context lost',
    )

    expect(formatBootState(null)).toBe('boot probe unavailable')
  })
})
