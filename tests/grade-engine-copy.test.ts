import fs from 'node:fs/promises'
import path from 'node:path'

import { expect, it } from 'vitest'

import { GRADE_ENGINE_DIR, GRADE_PUBLIC_DIR } from '../scripts/copy-grade-engine.mjs'

it('serves the browser the same engine files the server runs', async () => {
  const names = (await fs.readdir(GRADE_ENGINE_DIR)).sort()

  expect((await fs.readdir(GRADE_PUBLIC_DIR)).sort()).toEqual(names)

  for (const name of names) {
    const [engine, copy] = await Promise.all([
      fs.readFile(path.join(GRADE_ENGINE_DIR, name), 'utf8'),
      fs.readFile(path.join(GRADE_PUBLIC_DIR, name), 'utf8'),
    ])

    expect(copy, `run node scripts/copy-grade-engine.mjs (${name})`).toBe(engine)
  }
})
