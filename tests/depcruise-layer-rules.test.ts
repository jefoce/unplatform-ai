import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'

import { describe, expect, it } from 'vitest'
import { z } from 'zod'

interface Rule {
  name: string
  comment?: string
}

interface CruiserConfig {
  forbidden: Rule[]
}

interface Violation {
  rule: Rule
}

interface CruiseReport {
  summary: { violations: Violation[] }
}

interface ServerFixture {
  rule: string
  from: string
  to: string
}

interface RouteFixture {
  rule: string
  route: string
  to: string
}

const require = createRequire(import.meta.url)

const config = require('../.dependency-cruiser.cjs') as CruiserConfig

const DEPCRUISE = path.join(
  process.cwd(),
  'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs',
)

const ALLOWLIST = path.join(process.cwd(), 'docs', 'route-service-allowlist.json')

const RouteAllowlistSchema = z.record(z.string(), z.array(z.string()))

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-depcruise-layers-'))

const SERVER_FORBIDDEN: ServerFixture[] = [
  { rule: 'repos-and-fs-bottom', from: 'repos', to: 'services' },
  { rule: 'providers-no-upward', from: 'providers', to: 'tools' },
  { rule: 'providers-no-upward', from: 'providers', to: 'jobs' },
  { rule: 'providers-no-upward', from: 'providers', to: 'services' },
  { rule: 'jobs-no-services', from: 'jobs', to: 'services' },
  { rule: 'providers-no-local-media-lookup', from: 'providers', to: 'uploads' },
  { rule: 'tools-no-orchestration', from: 'tools', to: 'jobs' },
  { rule: 'tools-no-orchestration', from: 'tools', to: 'services' },
]

const SERVER_ALLOWED: ServerFixture[] = [{ rule: 'repos-and-fs-bottom', from: 'repos', to: 'fs' }]

const ROUTE_FORBIDDEN: RouteFixture[] = [
  { rule: 'routes-call-services', route: 'fixture-route-repos/route.ts', to: 'repos' },
  { rule: 'routes-call-services', route: 'fixture-route-jobs/route.ts', to: 'jobs' },
  { rule: 'routes-call-services', route: 'fixture-route-tools/route.ts', to: 'tools' },
]

const ROUTE_ALLOWED: RouteFixture[] = [
  { rule: 'routes-call-services', route: 'fixture-route-services/route.ts', to: 'services' },
]

function readAllowlist(): string[] {
  if (!fs.existsSync(ALLOWLIST)) {
    return []
  }

  return Object.keys(RouteAllowlistSchema.parse(JSON.parse(fs.readFileSync(ALLOWLIST, 'utf8'))))
}

function writeFile(relative: string, content: string): void {
  const full = path.join(ROOT, relative)

  fs.mkdirSync(path.dirname(full), { recursive: true })
  fs.writeFileSync(full, content)
}

function modulePath(dir: string): string {
  return `src/server/${dir}/fixture`
}

function relativeImport(fromFile: string, toModule: string): string {
  const relative = path.posix.relative(path.posix.dirname(fromFile), toModule)

  return relative.startsWith('.') ? relative : `./${relative}`
}

function writeServerImport(fixture: ServerFixture, kind: string, index: number): void {
  const file = `src/server/${fixture.from}/fixture-${kind}-${index}.ts`
  const spec = relativeImport(file, modulePath(fixture.to))

  writeFile(file, `import { fixture } from '${spec}'\n\nexport const value = fixture\n`)
}

function writeRouteImport(fixture: RouteFixture): void {
  const file = `src/app/api/${fixture.route}`
  const spec = relativeImport(file, modulePath(fixture.to))

  writeFile(file, `import { fixture } from '${spec}'\n\nexport const value = fixture\n`)
}

describe('server layer dependency rules', () => {
  it('flags each forbidden layer import and allows the listed ones', () => {
    const ruleNames = new Set(
      [...SERVER_FORBIDDEN, ...ROUTE_FORBIDDEN].map((fixture) => {
        return fixture.rule
      }),
    )

    for (const name of ruleNames) {
      expect(
        config.forbidden.some((rule) => {
          return rule.name === name
        }),
        `${name} exists`,
      ).toBe(true)
    }

    const allowlisted = readAllowlist()
      .slice(0, 1)
      .map((route): RouteFixture => {
        return { rule: 'routes-call-services', route, to: 'services' }
      })

    const serverFixtures = [...SERVER_FORBIDDEN, ...SERVER_ALLOWED]
    const routeFixtures = [...ROUTE_FORBIDDEN, ...ROUTE_ALLOWED, ...allowlisted]

    const targetDirs = new Set(
      [...serverFixtures, ...routeFixtures].map((fixture) => {
        return fixture.to
      }),
    )

    for (const dir of targetDirs) {
      writeFile(`${modulePath(dir)}.ts`, 'export const fixture = 1\n')
    }

    for (const [index, fixture] of serverFixtures.entries()) {
      writeServerImport(fixture, 'fixture', index)
    }

    for (const fixture of routeFixtures) {
      writeRouteImport(fixture)
    }

    const fixtureConfig = {
      forbidden: config.forbidden.filter((rule) => {
        return ruleNames.has(rule.name)
      }),
      options: { doNotFollow: { path: 'node_modules' }, tsPreCompilationDeps: true },
    }

    const configPath = path.join(ROOT, 'dependency-cruiser.json')

    fs.writeFileSync(configPath, JSON.stringify(fixtureConfig))

    const result = spawnSync(
      process.execPath,
      [DEPCRUISE, 'src', '--config', configPath, '--output-type', 'json'],
      { cwd: ROOT, encoding: 'utf8' },
    )

    const report = JSON.parse(result.stdout) as CruiseReport

    const fired = report.summary.violations.map((violation) => {
      return violation.rule.name
    })

    expect(fired.sort()).toEqual(
      [...SERVER_FORBIDDEN, ...ROUTE_FORBIDDEN]
        .map((fixture) => {
          return fixture.rule
        })
        .sort(),
    )
  })
})
