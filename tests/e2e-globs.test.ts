import { describe, expect, it } from 'vitest'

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
})
