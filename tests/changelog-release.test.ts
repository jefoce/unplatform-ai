import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

const CHANGELOG = fs.readFileSync('CHANGELOG.md', 'utf8')

/**
 * Lines of one version section, without the headings of the next version.
 */
function versionSection(version: string): string {
  const start = CHANGELOG.indexOf(`## ${version} -`)

  expect(start).toBeGreaterThan(-1)

  const next = CHANGELOG.indexOf('\n## ', start + 1)

  return CHANGELOG.slice(start, next === -1 ? undefined : next)
}

describe('0.6.0 release notes', () => {
  it('states the runtime mechanism without a size claim against 0.5.2', () => {
    const text = versionSection('0.6.0')

    expect(text).not.toContain('The app is smaller')
    expect(text).toContain('one copy of the ONNX runtime')
    expect(text).toContain('stay out of the installer')
  })

  it('documents the desktop and history behaviors', () => {
    const text = versionSection('0.6.0')

    const lines = [
      'Closing the window quits the app on Windows and Linux',
      'History filters by origin',
      'native file dialog',
      'connected folder',
      'web context menu',
      'Demo mode',
      'downloads folder',
      'allowlisted',
    ]

    for (const line of lines) {
      expect(text, line).toContain(line)
    }
  })

  it('offers Quality among the tool tiers', () => {
    const text = versionSection('0.6.0')

    expect(text).toContain('Fast, Balanced, Quality and Anime')
  })

  it('carries the undo, progress and website notes', () => {
    const text = versionSection('0.6.0')

    expect(text).toContain('Undo restores')
    expect(text).toContain('ring and a percent only for real progress')
    expect(text).toContain('Image tool runs write only the final result')
    expect(text).toContain('Unplatform website')
  })
})
