#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const ALLOWLIST = path.join('.github', 'old-names-allowlist.txt')
const OLD_ENV_PREFIX = ['C', 'F', '_'].join('')
const CHECKS = [
  ['old product name', new RegExp(['cheap', 'field'].join(''), 'i')],
  ['old folder name', new RegExp(['hig', 'gs', 'field'].join(''), 'i')],
  [
    'provider env prefix',
    new RegExp(
      [
        // Assignments in shell, dotenv and workflow files
        `\\b${OLD_ENV_PREFIX}[A-Z_]+\\s*[:=]`,
        // Environment property reads in scripts and tests
        `(?:process\\.env|import\\.meta\\.env|\\benv)\\.${OLD_ENV_PREFIX}[A-Z_]+`,
        // Quoted names passed to environment lookup helpers
        `['"\`]${OLD_ENV_PREFIX}[A-Z_]+['"\`]`,
        // Shell variable references
        `\\$\\{?${OLD_ENV_PREFIX}[A-Z_]+`,
      ].join('|'),
    ),
  ],
  ['old build flag', new RegExp(['cf', '-', 'build'].join(''))],
  ['old session key', new RegExp(['cf', '_', 'session'].join(''))],
  ['internal state prefix', new RegExp(['_', '_', 'cf', '_'].join(''))],
  ['secrets bridge prefix', new RegExp(['@', '@', 'cf', '-'].join(''))],
]
/**
 * Binary extensions that never carry source text.
 * Unknown binary formats are caught by the NUL sniff below.
 */
const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.icns',
  '.bmp',
  '.avif',
  '.tif',
  '.tiff',
  '.pdf',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.eot',
  '.mp3',
  '.mp4',
  '.m4a',
  '.mov',
  '.webm',
  '.wav',
  '.ogg',
  '.flac',
  '.aac',
  '.zip',
  '.gz',
  '.tgz',
  '.bz2',
  '.xz',
  '.zst',
  '.tar',
  '.7z',
  '.dmg',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.node',
  '.wasm',
  '.onnx',
  '.bin',
  '.dat',
  '.db',
  '.sqlite',
  '.class',
  '.o',
  '.a',
  '.lib',
  '.pdb',
  '.p12',
  '.msi',
  '.deb',
  '.rpm',
  '.appimage',
])
const BINARY_SNIFF_BYTES = 8 * 1024

/**
 * Repo-relative paths from the allowlist, comments and blanks skipped.
 */
async function readAllowlist() {
  const text = await fs.readFile(path.join(ROOT, ALLOWLIST), 'utf8')
  return new Set(
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#')),
  )
}

/**
 * Every tracked path, NUL separated so spaces survive.
 */
function trackedFiles() {
  const output = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' })
  return output.split('\0').filter(Boolean)
}

/**
 * Every line of a file that matches one of the checks.
 */
async function findMatches(file) {
  if (BINARY_EXTENSIONS.has(path.extname(file).toLowerCase())) {
    return []
  }

  const buffer = await fs.readFile(path.join(ROOT, file))

  if (buffer.subarray(0, BINARY_SNIFF_BYTES).includes(0)) {
    return []
  }

  const text = buffer.toString('utf8')
  const matches = []
  text.split(/\r?\n/).forEach((line, index) => {
    for (const [label, regex] of CHECKS) {
      if (regex.test(line)) matches.push(`${file}:${index + 1}: ${label}: ${line.trim()}`)
    }
  })
  return matches
}

async function main() {
  const allowed = await readAllowlist()
  const failures = []

  for (const file of trackedFiles()) {
    if (allowed.has(file)) continue
    failures.push(...(await findMatches(file)))
  }

  if (failures.length === 0) {
    console.log('[check-old-names] no old names in tracked files')
    return
  }

  console.error(failures.join('\n'))
  console.error(`[check-old-names] ${failures.length} old name(s) found`)
  process.exit(1)
}

await main()
