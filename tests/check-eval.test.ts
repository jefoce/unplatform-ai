import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { classifyHits, scanDynamicCode, zodJitlessConfigured } from '../scripts/check-eval.mjs'

const ROOTS: string[] = []

function fixtureRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'check-eval-'))

  ROOTS.push(root)

  return root
}

function writeFile(root: string, relative: string, body: string): void {
  const file = path.join(root, relative)

  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, body)
}

afterAll(() => {
  for (const root of ROOTS) {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

describe('check eval', () => {
  it('finds a new Function call', () => {
    const hits = scanDynamicCode('const f = new Function("return 1")')

    expect(
      hits.map((hit) => {
        return hit.kind
      }),
    ).toEqual(['new Function'])
  })

  it('finds a bare Function and an eval call', () => {
    expect(
      scanDynamicCode('Function("return this")()').map((hit) => {
        return hit.kind
      }),
    ).toEqual(['Function call'])

    expect(
      scanDynamicCode('globalThis.eval("1")').map((hit) => {
        return hit.kind
      }),
    ).toEqual(['eval call'])
  })

  it('finds a string passed to setTimeout', () => {
    expect(
      scanDynamicCode('setTimeout("run()", 1)').map((hit) => {
        return hit.kind
      }),
    ).toEqual(['setTimeout string'])
  })

  it('ignores named functions and the Function prototype', () => {
    expect(scanDynamicCode('isFunction(value) && Function.prototype')).toEqual([])
  })

  it('blocks the zod probe until the jitless entries are wired', () => {
    const hits = scanDynamicCode('return Function(""), !0')

    expect(classifyHits(hits, { isZodJitlessConfigured: false }).blocked).toHaveLength(1)
    expect(classifyHits(hits, { isZodJitlessConfigured: true }).allowed).toHaveLength(1)
  })

  it('always allows the lodash root fallback', () => {
    const hits = scanDynamicCode('Function("return this")()')
    const { allowed, blocked } = classifyHits(hits, { isZodJitlessConfigured: false })

    expect(blocked).toEqual([])
    expect(allowed[0]?.allow).toBe('lodash root')
  })

  it('does not allow an unrelated call next to the lodash fallback', () => {
    const hits = scanDynamicCode('Function("return this")() || new Function("evil")')
    const { blocked } = classifyHits(hits, { isZodJitlessConfigured: false })

    expect(
      blocked.map((hit) => {
        return hit.kind
      }),
    ).toEqual(['new Function'])
  })

  it('requires both instrumentation entries to import the jitless module', () => {
    const root = fixtureRoot()

    expect(zodJitlessConfigured(root)).toBe(false)

    writeFile(root, 'src/lib/zod-jitless.ts', 'z.config({ jitless: true })\n')
    writeFile(root, 'src/instrumentation.ts', "import '@/lib/zod-jitless'\n")
    writeFile(root, 'src/instrumentation-client.ts', "import '@/lib/zod-jitless'\n")

    expect(zodJitlessConfigured(root)).toBe(true)
  })
})
