import fs from 'node:fs'
import path from 'node:path'

import { type Rule, RuleTester } from 'eslint'
import tseslint from 'typescript-eslint'
import { describe, expect, it } from 'vitest'

import rule, { ENV_ALLOWLIST } from '../eslint-rules/env-allowlist.mjs'
import { SECRET_NAMES } from '../src/core/secret-names'
import { file, tableRows } from './helpers/docs-tables'
import { required } from './helpers/required'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } },
  },
})

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.mjs'])

const ENV_READS = [
  /process\.env\.([A-Za-z_][A-Za-z0-9_]*)/g,
  /process\.env\[['"]([A-Za-z_][A-Za-z0-9_]*)['"]\]/g,
]

/**
 * Framework, runtime and e2e names docs-drift tracks outside the env table.
 */
const INTERNAL_ENV_NAMES = new Set([
  'E2E_CLEAN_UP_APPLY_HOLD_MS',
  'E2E_TMPDIR',
  'E2E_TOOL_FAIL',
  'E2E_TOOL_FRAME_HOLD_MS',
  'E2E_TOOL_RUN_HOLD_MS',
  'NEXT_PUBLIC_APP_VERSION',
  'NEXT_PUBLIC_E2E_BUILD',
  'NEXT_PUBLIC_E2E_FAST',
  'NEXT_PUBLIC_E2E_TIME_SCALE',
  'NEXT_RUNTIME',
  'NODE_ENV',
])

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      if (full === file('src/server/secrets')) {
        return []
      }

      return sourceFiles(full)
    }

    return SOURCE_EXTENSIONS.has(path.extname(entry.name)) ? [full] : []
  })
}

function srcEnvNames(): string[] {
  return sourceFiles(file('src')).flatMap((source) => {
    const text = fs.readFileSync(source, 'utf8')

    return ENV_READS.flatMap((pattern) => {
      return [...text.matchAll(pattern)].map((match) => {
        return required(match[1], 'env read')
      })
    })
  })
}

function documentedEnvNames(): string[] {
  const rows = tableRows(
    fs.readFileSync(file('docs/DEVELOPMENT.md'), 'utf8'),
    '8. Environment variables',
  )

  return rows.flatMap((cells) => {
    const cell = cells[0] ?? ''

    return [...cell.matchAll(/[A-Z][A-Z0-9_]+/g)].map((match) => {
      return required(match[0], 'env name')
    })
  })
}

tester.run('env-allowlist', rule as Rule.RuleModule, {
  valid: [
    {
      name: 'allows an allowlisted env read',
      filename: 'src/server/config/mock-mode.ts',
      code: 'export const enabled = process.env.OPENROUTER_MOCK',
    },
    {
      name: 'allows an allowlisted computed literal env read',
      filename: 'src/server/fs/paths.ts',
      code: 'export const root = process.env["STORAGE_ROOT"]',
    },
    {
      name: 'passes process.env as an object',
      filename: 'src/core/constants.ts',
      code: `export function read(env = process.env) {
  return env.STORAGE_ROOT
}`,
    },
    {
      name: 'exempts the secrets folder',
      filename: 'src/server/secrets/index.ts',
      code: `const name = "OPENROUTER_API_KEY"
export const value = process.env.OPENROUTER_API_KEY
export const dynamic = process.env[name]`,
    },
  ],
  invalid: [
    {
      name: 'rejects a non-allowlisted env read',
      filename: 'src/server/config/flags.ts',
      code: 'export const enabled = process.env.SAVED_CATALOG_DIR',
      errors: [{ messageId: 'unlisted', data: { name: 'SAVED_CATALOG_DIR' } }],
    },
    {
      name: 'rejects a computed non-allowlisted env read',
      filename: 'src/server/config/flags.ts',
      code: 'export const enabled = process.env["SAVED_CATALOG_DIR"]',
      errors: [{ messageId: 'unlisted', data: { name: 'SAVED_CATALOG_DIR' } }],
    },
    {
      name: 'rejects a secret-shaped env read',
      filename: 'src/server/config/flags.ts',
      code: 'export const key = process.env.OPENROUTER_API_KEY',
      errors: [{ messageId: 'unlisted', data: { name: 'OPENROUTER_API_KEY' } }],
    },
    {
      name: 'rejects a dynamic process.env read',
      filename: 'src/server/config/flags.ts',
      code: `const name = "STORAGE_ROOT"
export const value = process.env[name]`,
      errors: [{ messageId: 'dynamic' }],
    },
  ],
})

describe('env allowlist', () => {
  it('never allows a secret name', () => {
    for (const name of ENV_ALLOWLIST) {
      expect(SECRET_NAMES, name).not.toContain(name)
      expect(name, name).not.toMatch(/^(OPENROUTER_(?!MOCK$)|R2_)/)
    }
  })

  it('lists every env read in src outside the secrets folder', () => {
    const allowed = new Set(ENV_ALLOWLIST)

    for (const name of srcEnvNames()) {
      expect(allowed.has(name), name).toBe(true)
    }
  })

  it('lists names the development docs or runtime track', () => {
    const documented = new Set(documentedEnvNames())

    for (const name of ENV_ALLOWLIST) {
      expect(documented.has(name) || INTERNAL_ENV_NAMES.has(name), name).toBe(true)
    }
  })
})
