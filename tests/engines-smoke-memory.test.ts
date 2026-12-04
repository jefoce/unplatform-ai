import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { isMainRssWithinLimit, MAIN_RSS_LIMIT_MB } from '../scripts/engines-smoke-memory.mjs'

const source = fs.readFileSync('scripts/engines-smoke.mjs', 'utf8')

describe('engines smoke main RSS limit', () => {
  it('pins the fixed ceiling at 432 MB', () => {
    expect(MAIN_RSS_LIMIT_MB).toBe(432)
  })

  it('allows the ceiling and rejects one megabyte over it', () => {
    expect(isMainRssWithinLimit(MAIN_RSS_LIMIT_MB)).toBe(true)
    expect(isMainRssWithinLimit(MAIN_RSS_LIMIT_MB - 1)).toBe(true)
    expect(isMainRssWithinLimit(MAIN_RSS_LIMIT_MB + 1)).toBe(false)
  })

  it('uses the helper for the after-unload comparison', () => {
    expect(source).toContain('isMainRssWithinLimit(afterUnload)')
    expect(source).not.toContain('afterUnload <= MAIN_RSS_LIMIT_MB')
    expect(source).not.toContain('const MAIN_RSS_LIMIT_MB')
  })
})
