import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

function filesUnder(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true })

  return entries.flatMap((entry) => {
    const full = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      return filesUnder(full)
    }

    return /\.tsx?$/.test(entry.name) ? [full] : []
  })
}

describe('tool run helper', () => {
  it('keeps createTool behind one helper in the feature tree', () => {
    const root = path.join(process.cwd(), 'src', 'features')

    const callers = filesUnder(root)
      .filter((file) => {
        return readFileSync(file, 'utf8').includes('createTool(')
      })
      .map((file) => {
        return path.relative(process.cwd(), file)
      })

    expect(callers).toEqual([path.join('src', 'features', 'tools', 'tool-run.ts')])
  })
})
