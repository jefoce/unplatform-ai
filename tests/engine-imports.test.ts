import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { engineCycleFailures, engineImportFailures } from '../scripts/check-engine-imports.mjs'

const ROOTS: string[] = []

function toolsRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-imports-'))

  ROOTS.push(root)

  return root
}

function writeModule(root: string, relative: string, body: string): void {
  const file = path.join(root, 'src/server/tools', relative)

  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, body)
}

afterAll(() => {
  for (const root of ROOTS) {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

describe('engine imports', () => {
  it('accepts builtins, packages and copied relative modules', () => {
    const root = toolsRoot()

    writeModule(
      root,
      'ok.mjs',
      "import fs from 'node:fs'\nimport sharp from 'sharp'\nimport './peer.mjs'\n",
    )

    writeModule(root, 'peer.mjs', 'export const peer = 1\n')

    expect(engineImportFailures(root)).toEqual([])
  })

  it('reports a relative import cycle', () => {
    const root = toolsRoot()

    writeModule(root, 'a.mjs', "import './b.mjs'\n")
    writeModule(root, 'b.mjs', "import './a.mjs'\n")

    const failures = engineCycleFailures(root).join('\n')

    expect(failures).toContain('a.mjs')
    expect(failures).toContain('b.mjs')
  })

  it('accepts an acyclic module graph', () => {
    const root = toolsRoot()

    writeModule(root, 'a.mjs', "import './b.mjs'\n")
    writeModule(root, 'b.mjs', "import './c.mjs'\n")
    writeModule(root, 'c.mjs', 'export const c = 1\n')

    expect(engineCycleFailures(root)).toEqual([])
  })

  it('rejects a source import, a missing module and an unknown package', () => {
    const root = toolsRoot()

    writeModule(
      root,
      'bad.mjs',
      "import './peer.ts'\nimport './missing.mjs'\nimport 'not-a-real-package'\n",
    )

    const failures = engineImportFailures(root).join('\n')

    expect(failures).toContain('peer.ts')
    expect(failures).toContain('missing.mjs')
    expect(failures).toContain('not-a-real-package')
  })
})
