import { execFileSync } from 'node:child_process'

import { describe, expect, it } from 'vitest'

const BASE_REF = 'v0.6.0'
const ALLOWED_TYPES = new Set(['FIX', 'FEAT', 'TEST', 'CODE', 'DOCS', 'PERF', 'STYLE'])
const LEGACY_EXEMPT = '04be94b32'

// Merging a version branch squashes it into one commit titled X.Y.Z, checked by release-version.sh.
const RELEASE_SUBJECT = /^\d+\.\d+\.\d+$/

interface CommitLine {
  hash: string
  parents: string[]
  subject: string
}

function parseCommits(log: string): CommitLine[] {
  return log
    .split('\n')
    .filter((line) => {
      return line.trim() !== ''
    })
    .map((line) => {
      const [hash = '', parents = '', subject = ''] = line.split('\x1f')

      return { hash, parents: parents.split(' ').filter(Boolean), subject }
    })
}

function isExempt(commit: CommitLine): boolean {
  return commit.hash.startsWith(LEGACY_EXEMPT) || RELEASE_SUBJECT.test(commit.subject)
}

function subjectType(subject: string): string {
  const colon = subject.indexOf(':')

  if (colon < 0) {
    return ''
  }

  return subject.slice(0, colon).trim()
}

function commitOffenders(commits: CommitLine[]): string[] {
  return commits
    .filter((commit) => {
      return commit.parents.length <= 1 && !isExempt(commit)
    })
    .filter((commit) => {
      return !ALLOWED_TYPES.has(subjectType(commit.subject))
    })
    .map((commit) => {
      return `${commit.hash.slice(0, 9)} ${commit.subject}`
    })
}

function actualCommits(): CommitLine[] {
  let log = ''

  try {
    log = execFileSync('git', ['log', '--format=%H%x1f%P%x1f%s', `${BASE_REF}..HEAD`], {
      encoding: 'utf8',
      cwd: process.cwd(),
    })
  } catch (error) {
    throw new Error(`Cannot read commits from ${BASE_REF} to HEAD. Fetch full history with tags.`, {
      cause: error,
    })
  }

  return parseCommits(log)
}

describe('commit subject types', () => {
  it('accepts every allowed type and ignores merges', () => {
    const commits: CommitLine[] = [
      { hash: 'aaaaaaa11', parents: ['0'], subject: 'FIX: 0.6.1 Fix a thing' },
      { hash: 'aaaaaaa12', parents: ['0'], subject: 'FEAT: 0.6.1 Add a thing' },
      { hash: 'aaaaaaa13', parents: ['0'], subject: 'TEST: 0.6.1 Test a thing' },
      { hash: 'aaaaaaa14', parents: ['0'], subject: 'CODE: 0.6.1 Share a helper' },
      { hash: 'aaaaaaa15', parents: ['0'], subject: 'DOCS: 0.6.1 Document a thing' },
      { hash: 'aaaaaaa16', parents: ['0'], subject: 'PERF: 0.6.1 Speed up a thing' },
      { hash: 'aaaaaaa17', parents: ['0'], subject: 'STYLE: 0.6.1 Format a thing' },
      {
        hash: 'aaaaaaa18',
        parents: ['aaaaaaa11', 'aaaaaaa12'],
        subject: 'Merge branch releases',
      },
    ]

    expect(commitOffenders(commits)).toEqual([])
  })

  it('rejects a disallowed type and a missing type prefix', () => {
    const commits: CommitLine[] = [
      { hash: 'bbbbbbb21', parents: ['0'], subject: 'REFACTOR: 0.6.1 Move a thing' },
      { hash: 'bbbbbbb22', parents: ['0'], subject: 'Tidy the folder' },
    ]

    expect(commitOffenders(commits)).toEqual([
      'bbbbbbb21 REFACTOR: 0.6.1 Move a thing',
      'bbbbbbb22 Tidy the folder',
    ])
  })

  it('exempts only the legacy commit', () => {
    const commits: CommitLine[] = [
      {
        hash: `${LEGACY_EXEMPT}0000000000000000000000000000000`,
        parents: ['0'],
        subject: 'REFACTOR: 0.6.1 Move shared contracts',
      },
      {
        hash: 'ccccccc31',
        parents: ['0'],
        subject: 'REFACTOR: 0.6.1 Another move',
      },
    ]

    expect(commitOffenders(commits)).toEqual(['ccccccc31 REFACTOR: 0.6.1 Another move'])
  })

  it('accepts only an exact version as a release commit', () => {
    const commits: CommitLine[] = [
      { hash: 'ddddddd41', parents: ['0'], subject: '0.6.1' },
      { hash: 'ddddddd42', parents: ['0'], subject: '0.6.1 Fix a thing' },
      { hash: 'ddddddd43', parents: ['0'], subject: 'v0.6.1' },
    ]

    expect(commitOffenders(commits)).toEqual(['ddddddd42 0.6.1 Fix a thing', 'ddddddd43 v0.6.1'])
  })

  it('uses only allowed subject types from the release tag to HEAD', () => {
    expect(commitOffenders(actualCommits())).toEqual([])
  })
})
