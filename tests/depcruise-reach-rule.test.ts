import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

interface Rule {
  name: string
}

interface CruiserConfig {
  forbidden: Rule[]
}

const require = createRequire(import.meta.url)

const config = require('../.dependency-cruiser.cjs') as CruiserConfig

const DEPCRUISE = path.join(
  process.cwd(),
  'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs',
)

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-depcruise-reach-'))

function write(file: string, content: string): void {
  const full = path.join(ROOT, 'src/server', file)

  fs.mkdirSync(path.dirname(full), { recursive: true })
  fs.writeFileSync(full, content)
}

afterAll(() => {
  fs.rmSync(ROOT, { recursive: true, force: true })
})

describe('jobs-never-reach-services', () => {
  it('flags a service reached through a helper, not only a direct import', () => {
    write('services/target.ts', 'export const value = 1\n')
    write('services/safe.ts', 'export const other = 1\n')
    write('tools/helper.ts', "export { value } from '../services/target'\n")
    write('tools/clean.ts', 'export const clean = 1\n')
    write('jobs/detour.ts', "export { value } from '../tools/helper'\n")
    write('jobs/fine.ts', "export { clean } from '../tools/clean'\n")

    const forbidden = config.forbidden.filter((rule) => {
      return rule.name === 'jobs-never-reach-services'
    })

    expect(forbidden).toHaveLength(1)

    const configPath = path.join(ROOT, 'dependency-cruiser.json')

    fs.writeFileSync(
      configPath,
      JSON.stringify({ forbidden, options: { tsPreCompilationDeps: true } }),
    )

    const result = spawnSync(
      process.execPath,
      [DEPCRUISE, 'src', '--config', configPath, '--output-type', 'json'],
      { cwd: ROOT, encoding: 'utf8' },
    )

    const report = JSON.parse(result.stdout) as {
      summary: { violations: { from: string; to: string }[] }
    }

    expect(
      report.summary.violations.map((violation) => {
        return `${violation.from} -> ${violation.to}`
      }),
    ).toEqual(['src/server/jobs/detour.ts -> src/server/services/target.ts'])
  })
})
