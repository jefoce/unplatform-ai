import { describe, expect, it } from 'vitest'

import { formatFailureDiagnostics } from './lib/failure-report.mjs'

const DIAGNOSTICS = [
  'app server exit code: null signal: SIGKILL',
  '--- app server stdout (last 80 lines) ---',
  'Ready',
  '--- app server stderr (last 80 lines) ---',
  'engine worker exited code 1',
].join('\n')

describe('formatFailureDiagnostics', () => {
  it('labels the block with the case, the width and the attempt', () => {
    const block = formatFailureDiagnostics({
      name: 'tools/mask',
      width: 1440,
      attempt: 2,
      diagnostics: DIAGNOSTICS,
    })

    expect(block).toContain('# diagnostics tools/mask 1440 attempt 2')
  })

  it('keeps the exit code, the signal and both server tails', () => {
    const block = formatFailureDiagnostics({
      name: 'tools/mask-aspect',
      width: 2560,
      attempt: 1,
      diagnostics: DIAGNOSTICS,
    })

    expect(block).toContain('app server exit code: null signal: SIGKILL')
    expect(block).toContain('engine worker exited code 1')
  })

  it('ends with one newline and no trailing spaces', () => {
    const block = formatFailureDiagnostics({
      name: 'tools/mask',
      width: 1440,
      attempt: 1,
      diagnostics: `${DIAGNOSTICS}\n\n`,
    })

    expect(block.endsWith('engine worker exited code 1\n')).toBe(true)
  })
})
