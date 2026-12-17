import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

const PACKAGE = JSON.parse(fs.readFileSync('package.json', 'utf8')) as {
  dependencies: Record<string, string>
}

const NEXT_VERSION = PACKAGE.dependencies.next

const NOTICES = fs.readFileSync('THIRD_PARTY_NOTICES.md', 'utf8')
const DEVELOPMENT = fs.readFileSync('docs/DEVELOPMENT.md', 'utf8')

describe('Next version in the release docs', () => {
  it('matches the bundled runtime row', () => {
    const row = NOTICES.split('\n').find((line) => {
      return line.startsWith('| Next.js')
    })

    expect(row).toBeDefined()
    expect(row).toContain(NEXT_VERSION)
  })

  it('matches the route-trace note', () => {
    expect(DEVELOPMENT).toContain(`Next ${NEXT_VERSION}`)
    expect(DEVELOPMENT).not.toContain('Next 16.4.2')
  })
})
