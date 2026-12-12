import { describe, expect, it } from 'vitest'

import { CHANGED_EMPTY_WARNING, changedRefFromArgs, pickChangedBase } from './e2e/lib/changed.mjs'
import { matchesGlob, selectChangedFiles } from './e2e/lib/globs.mjs'

describe('matchesGlob', () => {
  it('matches any path under a double star', () => {
    expect(matchesGlob('src/features/x/**', 'src/features/x/a.ts')).toBe(true)
    expect(matchesGlob('src/features/x/**', 'src/features/x/a/b.ts')).toBe(true)
    expect(matchesGlob('src/features/x/**', 'src/features/y/a.ts')).toBe(false)
  })

  it('keeps a single star inside one segment', () => {
    expect(matchesGlob('src/features/x/*.ts', 'src/features/x/a.ts')).toBe(true)
    expect(matchesGlob('src/features/x/*.ts', 'src/features/x/a/b.ts')).toBe(false)
  })

  it('matches zero directories for a double star slash', () => {
    expect(matchesGlob('src/**/*.ts', 'src/a.ts')).toBe(true)
    expect(matchesGlob('src/**/*.ts', 'src/x/a.ts')).toBe(true)
  })

  it('escapes regular expression characters', () => {
    expect(matchesGlob('src/features/x/a.test.ts', 'src/features/x/a.test.ts')).toBe(true)
    expect(matchesGlob('src/features/x/a.test.ts', 'src/features/x/aXtest.ts')).toBe(false)
  })
})

describe('selectChangedFiles', () => {
  const files = [
    { file: 'tests/e2e/cases/alpha-checker.mjs', globs: ['src/features/history/**'] },
    { file: 'tests/e2e/cases/settings.mjs', globs: ['src/features/settings/**'] },
    { file: 'tests/e2e/cases/layout.mjs', globs: ['src/ui/**'] },
  ]

  it('keeps only the files whose globs match', () => {
    const selected = selectChangedFiles(files, [
      'src/features/history/list/Tile.tsx',
      'src/ui/Button.tsx',
    ])

    expect(
      selected.map((entry: { file: string }) => {
        return entry.file
      }),
    ).toEqual(['tests/e2e/cases/alpha-checker.mjs', 'tests/e2e/cases/layout.mjs'])
  })

  it('keeps nothing when no glob matches', () => {
    expect(selectChangedFiles(files, ['src/server/jobs/poller.ts'])).toEqual([])
  })

  it('keeps a case file whose own path changed without a glob match', () => {
    const selected = selectChangedFiles(files, ['tests/e2e/cases/settings.mjs'])

    expect(
      selected.map((entry: { file: string }) => {
        return entry.file
      }),
    ).toEqual(['tests/e2e/cases/settings.mjs'])
  })
})

describe('changedRefFromArgs', () => {
  it('keeps a plain --changed without a ref', () => {
    expect(changedRefFromArgs(['--changed'])).toEqual({ isChanged: true, ref: null })
  })

  it('uses the ref from --changed=<ref>', () => {
    expect(changedRefFromArgs(['--changed=origin/releases'])).toEqual({
      isChanged: true,
      ref: 'origin/releases',
    })
  })

  it('ignores runs without the flag', () => {
    expect(changedRefFromArgs(['--width=1440'])).toEqual({ isChanged: false, ref: null })
  })
})

describe('pickChangedBase', () => {
  it('prefers E2E_CHANGED_BASE', () => {
    expect(pickChangedBase({ envBase: 'origin/main', mergeBase: 'abc123' })).toBe('origin/main')
  })

  it('falls back to the round merge base', () => {
    expect(pickChangedBase({ envBase: '', mergeBase: 'abc123' })).toBe('abc123')
  })

  it('falls back to the parent commit when the merge base is missing', () => {
    expect(pickChangedBase({ envBase: undefined, mergeBase: '' })).toBe('HEAD~1')
  })
})

describe('changed warning', () => {
  it('names the empty match', () => {
    expect(CHANGED_EMPTY_WARNING).toBe(
      'WARNING: --changed matched 0 case files, nothing was tested',
    )
  })
})
