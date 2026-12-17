import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const SERVER_DIR = path.join(process.cwd(), 'src/server')

function serverFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      return serverFiles(full)
    }

    if (!entry.name.endsWith('.ts') || entry.name.endsWith('.d.ts')) {
      return []
    }

    return [full]
  })
}

describe('server-only', () => {
  it('imports server-only at the top of every server module', () => {
    const missing = serverFiles(SERVER_DIR).filter((file) => {
      const head = readFileSync(file, 'utf8').split('\n').slice(0, 3).join('\n')

      return !head.includes("import 'server-only'")
    })

    expect(missing).toEqual([])
  })
})
