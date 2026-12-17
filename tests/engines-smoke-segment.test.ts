import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

const source = fs.readFileSync('scripts/engines-smoke.mjs', 'utf8')

describe('engines smoke segment', () => {
  it('runs the app encode path instead of a smoke tensor fixture', () => {
    expect(source).not.toContain('segmentTensor')
    expect(source).toContain('client.encode(SEGMENT_IMAGE')
  })
})
