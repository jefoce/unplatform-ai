import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()
const SCOPES = ['src', 'tests', 'scripts', 'eslint-rules']

const BINARY_EXTENSIONS = new Set([
  '.aac',
  '.bin',
  '.br',
  '.gif',
  '.gz',
  '.ico',
  '.jpeg',
  '.jpg',
  '.mov',
  '.mp3',
  '.mp4',
  '.onnx',
  '.otf',
  '.pdf',
  '.png',
  '.ttf',
  '.wav',
  '.webm',
  '.webp',
  '.woff',
  '.woff2',
  '.zip',
])

const LABEL_PATTERNS = [
  { label: 'short sequence code', pattern: /\br\d{2}\b/i },
  { label: 'step sequence code', pattern: /\bpass\d+\b/i },
  { label: 'worded sequence number', pattern: /\bround[\s_-]?\d+\b/i },
  {
    label: 'editor role word',
    pattern: new RegExp(`\\b${['re', 'view'].join('')}(er)?\\b`),
  },
  { label: 'license clause word', pattern: new RegExp(['adden', 'dum'].join(''), 'i') },
]

const LICENSE_CLAUSE = ['adden', 'dum'].join('')

interface AllowEntry {
  file: string
  text: string
  reason: string
}

interface Offense {
  file: string
  line: number
  label: string
}

const ALLOWLIST: AllowEntry[] = [
  {
    file: 'scripts/spdx-texts.mjs',
    text: LICENSE_CLAUSE,
    reason: 'Quoted license text contains the standard attribution clause.',
  },
  {
    file: 'scripts/models/licenses/gfpgan-LICENSE.txt',
    text: LICENSE_CLAUSE,
    reason: 'Bundled license text contains the standard attribution clause.',
  },
  {
    file: 'src/core/mlx/popular-loras.json',
    text: ['exact-r', '80.safetensors'].join(''),
    reason: 'Name of a file on Hugging Face, where the number is the LoRA rank.',
  },
]

function isBinaryFile(file: string): boolean {
  return BINARY_EXTENSIONS.has(path.extname(file).toLowerCase())
}

function readText(file: string): string | null {
  if (isBinaryFile(file)) {
    return null
  }

  const bytes = fs.readFileSync(file)

  if (bytes.includes(0)) {
    return null
  }

  return bytes.toString('utf8')
}

function validateAllowlist(entries: AllowEntry[]): void {
  for (const entry of entries) {
    if (entry.file.trim() === '' || entry.text.trim() === '' || entry.reason.trim() === '') {
      throw new Error('Every allowlist entry needs a file, a text and a reason')
    }
  }
}

function pathOffenses(file: string): Offense[] {
  const offenses: Offense[] = []

  for (const { label, pattern } of LABEL_PATTERNS) {
    if (pattern.test(file)) {
      offenses.push({ file, line: 0, label })
    }
  }

  return offenses
}

function textOffenses(params: {
  file: string
  text: string
  allowlist: AllowEntry[]
  used: Set<number>
}): Offense[] {
  const { file, text, allowlist, used } = params
  const offenses: Offense[] = []
  const lines = text.split('\n')

  for (const [index, original] of lines.entries()) {
    let line = original

    for (const [entryIndex, entry] of allowlist.entries()) {
      if (entry.file !== file || !line.includes(entry.text)) {
        continue
      }

      used.add(entryIndex)
      line = line.replaceAll(entry.text, '')
    }

    for (const { label, pattern } of LABEL_PATTERNS) {
      if (pattern.test(line)) {
        offenses.push({ file, line: index + 1, label })
      }
    }
  }

  return offenses
}

function scopeFiles(): string[] {
  const listed = execFileSync('git', ['ls-files', '-z', '--', ...SCOPES], {
    cwd: ROOT,
    encoding: 'utf8',
  })

  return listed.split('\0').filter((relative) => {
    return relative !== ''
  })
}

function scanRepository(): { offenses: Offense[]; used: Set<number> } {
  validateAllowlist(ALLOWLIST)

  const used = new Set<number>()
  const offenses: Offense[] = []

  for (const relative of scopeFiles()) {
    offenses.push(...pathOffenses(relative))

    const text = readText(path.join(ROOT, relative))

    if (text === null) {
      continue
    }

    offenses.push(...textOffenses({ file: relative, text, allowlist: ALLOWLIST, used }))
  }

  return { offenses, used }
}

function unusedAllowlist(allowlist: AllowEntry[], used: Set<number>): AllowEntry[] {
  return allowlist.filter((entry, index) => {
    return !used.has(index)
  })
}

function unusedEntries(used: Set<number>): AllowEntry[] {
  return unusedAllowlist(ALLOWLIST, used)
}

describe('neutral artifact labels', () => {
  it('keeps paths and text free of dated sequence and role labels', () => {
    const { offenses, used } = scanRepository()

    expect(offenses).toEqual([])
    expect(unusedEntries(used)).toEqual([])
  })

  it('requires a reason on every allowlist entry', () => {
    expect(() => {
      validateAllowlist([{ file: 'notes.txt', text: 'word', reason: ' ' }])
    }).toThrow('reason')
  })

  it('flags an allowlist entry that no file uses', () => {
    const entry = { file: 'notes.txt', text: 'word', reason: 'Something real' }

    expect(unusedAllowlist([entry], new Set())).toEqual([entry])
    expect(unusedAllowlist([entry], new Set([0]))).toEqual([])
  })

  it('accepts an allowlisted license clause', () => {
    const entry = {
      file: 'license.txt',
      text: LICENSE_CLAUSE,
      reason: 'Quoted license clause',
    }

    const used = new Set<number>()

    const offenses = textOffenses({
      file: 'license.txt',
      text: `text ${LICENSE_CLAUSE} here`,
      allowlist: [entry],
      used,
    })

    expect(offenses).toEqual([])
    expect(used.size).toBe(1)
  })

  it('rejects each label in file names', () => {
    const names = [
      ['r', '51-options'].join(''),
      ['pass', '14'].join(''),
      ['round', '7'].join(''),
      ['re', 'viewer'].join(''),
      LICENSE_CLAUSE,
    ]

    for (const name of names) {
      expect(pathOffenses(`tests/e2e/cases/${name}.mjs`).length).toBeGreaterThan(0)
    }
  })

  it('rejects each label in comments and strings', () => {
    const values = [
      ['r', '52-c2'].join(''),
      ['r', '49-error-panel'].join(''),
      ['pass', '5-after'].join(''),
      ['round', '7'].join(''),
      ['round', ' 16'].join(''),
      ['re', 'viewer'].join(''),
      ['re', 'view'].join(''),
      LICENSE_CLAUSE,
    ]

    for (const value of values) {
      const offenses = textOffenses({
        file: 'tests/example.test.ts',
        text: `// note ${value} here`,
        allowlist: [],
        used: new Set(),
      })

      expect(offenses.length, value).toBeGreaterThan(0)
    }
  })
})
