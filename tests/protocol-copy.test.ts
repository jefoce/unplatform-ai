import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { isEmpty } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { isNonEmptyString } from '../src/core/guards'
import { required } from './helpers/required'

const VENDORED_ROOT = path.join(process.cwd(), 'docs/protocol/upai-1')

const PACK_ENV = process.env.UPAI_PACK_ROOT?.trim()

const PACK_ROOT = isNonEmptyString(PACK_ENV)
  ? PACK_ENV
  : path.resolve(process.cwd(), '..', 'unplatform-ai-provider-node')

const SOURCE = fs.readFileSync(path.join(VENDORED_ROOT, 'SOURCE'), 'utf8')
const COMMIT = required(/^commit:\s*(\S+)$/m.exec(SOURCE)?.[1], 'commit in SOURCE')

interface PackSnapshot {
  files: string[]
  error: string
}

/** Files under a directory, relative and slash separated. */
function filesUnder(dir: string): string[] {
  return fs
    .readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((entry) => {
      return fs.statSync(path.join(dir, entry)).isFile()
    })
    .map((entry) => {
      return entry.split(path.sep).join('/')
    })
}

function gitAt(root: string, args: string[]): string {
  return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' })
}

/**
 * Files under `protocol/` at the pinned commit, relative to `protocol/`.
 */
function pinnedFiles(root: string, commit: string): string[] {
  return gitAt(root, ['ls-tree', '-r', '--name-only', commit, 'protocol/'])
    .split('\n')
    .filter((line) => {
      return line.length > 0
    })
    .map((line) => {
      return line.replace(/^protocol\//, '')
    })
}

/**
 * Bytes of a pinned file, read from git rather than the working tree.
 */
function pinnedBytes(rel: string): Buffer {
  return execFileSync('git', ['-C', PACK_ROOT, 'show', `${COMMIT}:protocol/${rel}`], {
    maxBuffer: 10 * 1024 * 1024,
  })
}

/**
 * Reads the pack snapshot at a commit.
 * A commit missing from every branch of the remote explains how to fix it.
 */
function readPackAt(root: string, commit: string): PackSnapshot {
  if (!fs.existsSync(root)) {
    return { files: [], error: `pack not found at ${root}` }
  }

  try {
    return { files: pinnedFiles(root, commit), error: '' }
  } catch (error) {
    const detail = error instanceof Error ? error.message.split('\n')[0] : String(error)

    return {
      files: [],
      error: `commit ${commit} is not on any branch of the pack remote. Push the pack branch that has it. ${detail}`,
    }
  }
}

function readPack(): PackSnapshot {
  return readPackAt(PACK_ROOT, COMMIT)
}

const PACK = readPack()
const IS_CI = process.env.CI === '1' || process.env.CI === 'true'
const HAS_PACK_ENV = isNonEmptyString(PACK_ENV)
const IS_MISSING = !isEmpty(PACK.error)
const SUITE = IS_MISSING ? `vendored upai/1 tree (skipped: ${PACK.error})` : 'vendored upai/1 tree'

describe.skipIf(!IS_CI || !HAS_PACK_ENV || !IS_MISSING)('vendored upai/1 tree in CI', () => {
  it('has the pinned pack repo checked out', () => {
    expect(PACK.error).toBe('')
  })
})

describe('pack snapshot', () => {
  it('explains a commit missing from the pack remote', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'protocol-pack-'))

    try {
      execFileSync('git', ['init', '-q', root])

      const commit = 'f08f344000000000000000000000000000000000'
      const snapshot = readPackAt(root, commit)

      expect(snapshot.files).toEqual([])

      expect(snapshot.error).toContain(
        `commit ${commit} is not on any branch of the pack remote. Push the pack branch that has it.`,
      )
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
})

describe.skipIf(IS_MISSING)(SUITE, () => {
  it('matches the pinned pack file list', () => {
    const vendored = filesUnder(VENDORED_ROOT).filter((name) => {
      return name !== 'SOURCE'
    })

    expect(vendored.sort()).toEqual([...PACK.files].sort())
  })

  it('matches every pinned pack file byte for byte', () => {
    for (const rel of PACK.files) {
      const vendored = fs.readFileSync(path.join(VENDORED_ROOT, rel))

      expect(vendored.equals(pinnedBytes(rel)), rel).toBe(true)
    }
  })
})
