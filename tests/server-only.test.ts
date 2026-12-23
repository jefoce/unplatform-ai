import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

const SERVER_DIR = path.join(process.cwd(), 'src/server')
const SERVER_ONLY_IMPORT = "import 'server-only'"
const TEMP_ROOTS: string[] = []

/**
 * Engine workers ship with engines/ and run in a child process without server-only.
 */
function isEngineWorker(root: string, file: string): boolean {
  const rel = path.relative(root, file).split(path.sep).join('/')

  return rel.startsWith('tools/') && rel.endsWith('.mjs')
}

function serverFiles(root: string, dir = root): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      return serverFiles(root, full)
    }

    if (entry.name.endsWith('.d.ts')) {
      return []
    }

    const isModule = entry.name.endsWith('.ts') || entry.name.endsWith('.mjs')

    if (!isModule) {
      return []
    }

    return [full]
  })
}

function missingServerOnly(root: string): string[] {
  return serverFiles(root).filter((file) => {
    if (isEngineWorker(root, file)) {
      return false
    }

    const head = fs.readFileSync(file, 'utf8').split('\n').slice(0, 3).join('\n')

    return !head.includes(SERVER_ONLY_IMPORT)
  })
}

function tempServerRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'server-only-'))

  TEMP_ROOTS.push(root)

  return root
}

function writeFile(root: string, relative: string, body: string): void {
  const file = path.join(root, relative)

  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, body)
}

afterAll(() => {
  for (const root of TEMP_ROOTS) {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

describe('server-only', () => {
  it('imports server-only at the top of every server module', () => {
    expect(
      missingServerOnly(SERVER_DIR)
        .map((file) => {
          return path.relative(SERVER_DIR, file).split(path.sep).join('/')
        })
        .sort(),
    ).toEqual([])
  })

  it('exempts only engine worker .mjs modules under tools', () => {
    const root = tempServerRoot()

    writeFile(root, 'jobs/run.mjs', 'export const run = 1\n')
    writeFile(root, 'jobs/ok.mjs', `${SERVER_ONLY_IMPORT}\n`)
    writeFile(root, 'jobs/plain.ts', 'export const plain = 1\n')
    writeFile(root, 'tools/onnx/worker.mjs', 'export const worker = 1\n')

    const offenders = missingServerOnly(root)
      .map((file) => {
        return path.relative(root, file).split(path.sep).join('/')
      })
      .sort()

    expect(offenders).toEqual(['jobs/plain.ts', 'jobs/run.mjs'].sort())
  })
})
