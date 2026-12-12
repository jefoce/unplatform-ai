import { describe, expect, it } from 'vitest'

import { engineExitText } from '@/core/tools/tool-errors'

describe('engine exit text', () => {
  it('turns a crash code into a sentence with an action', () => {
    const text = engineExitText({ isReady: true })

    expect(text).toBe('The engine crashed. Try again or reinstall.')
    expect(text).not.toMatch(/\d/)
  })

  it('turns a start failure into a sentence with an action', () => {
    expect(engineExitText({ isReady: false })).toBe(
      'The engine failed to start. Try again or reinstall.',
    )
  })
})
