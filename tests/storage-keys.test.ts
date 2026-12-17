import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { STORAGE_KEY_LIST, STORAGE_KEYS } from '@/lib/storage-keys'

import {
  STORAGE_KEY_LIST as E2E_STORAGE_KEY_LIST,
  STORAGE_KEYS as E2E_STORAGE_KEYS,
} from './e2e/lib/storage-keys.mjs'
import { toPosixRelative } from './helpers/paths'

const SRC = path.join(process.cwd(), 'src')
const KEY_FILE = path.join('lib', 'storage-keys.ts')
const STORAGE_FILE = path.join('lib', 'local-store.ts')
const KEY_LITERAL = /['"`]([^'"`]*)['"`]/g
const PERSIST_NAME = /\bname:\s*['"`]/
const DIRECT_STORAGE = /\b(?:localStorage|sessionStorage)\./

const isKeyLiteral = (value: string): boolean => {
  return (
    value.startsWith('unplatform-ai:') || value === 'glass-level' || value === 'tool.restore.kind'
  )
}

const sourceFiles = (): string[] => {
  return fs.readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((file) => {
    return file.endsWith('.ts') || file.endsWith('.tsx')
  })
}

interface LineScanParams {
  file: string
  line: string
  index: number
  hasPersist: boolean
}

function lineOffenses(params: LineScanParams): string[] {
  const { file, line, index, hasPersist } = params
  const offenses: string[] = []
  const where = `${file}:${String(index + 1)}`

  const literals = Array.from(line.matchAll(KEY_LITERAL), (match) => {
    return match[1] ?? ''
  })

  if (literals.some(isKeyLiteral)) {
    offenses.push(`${where} storage key literal: ${line.trim()}`)
  }

  if (hasPersist && PERSIST_NAME.test(line)) {
    offenses.push(`${where} persist name literal: ${line.trim()}`)
  }

  if (file !== toPosixRelative(STORAGE_FILE) && DIRECT_STORAGE.test(line)) {
    offenses.push(`${where} direct storage call: ${line.trim()}`)
  }

  return offenses
}

function findOffenses(): string[] {
  const offenses: string[] = []

  for (const file of sourceFiles()) {
    if (file === KEY_FILE) {
      continue
    }

    const lines = fs.readFileSync(path.join(SRC, file), 'utf8').split('\n')
    const shown = toPosixRelative(file)

    const hasPersist = lines.some((line) => {
      return /\bpersist\s*\(/.test(line)
    })

    const found = lines.flatMap((line, index) => {
      return lineOffenses({ file: shown, line, index, hasPersist })
    })

    offenses.push(...found)
  }

  return offenses
}

describe('storage keys', () => {
  it('keeps the e2e mirror equal', () => {
    expect(E2E_STORAGE_KEYS).toEqual(STORAGE_KEYS)
    expect(E2E_STORAGE_KEY_LIST).toEqual(STORAGE_KEY_LIST)
  })

  it('has no storage key literal, persist name literal or direct storage call in src', () => {
    expect(findOffenses()).toEqual([])
  })
})
