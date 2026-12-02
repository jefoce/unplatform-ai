import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const GLOBALS = fs.readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8')

function block(name: string): string {
  const start = GLOBALS.indexOf(`@utility ${name} {`)

  if (start < 0) {
    throw new Error(`Missing @utility ${name}`)
  }

  const end = GLOBALS.indexOf('\n}', start)

  return GLOBALS.slice(start, end)
}

describe('field liquid tone', () => {
  it('keeps the liquid blend neutral', () => {
    const blend = block('liquid-blend')

    expect(blend).toContain('--liquid-tone')
    expect(blend).not.toContain('--color-accent')
  })

  it('keeps the workspace air free of accent', () => {
    const start = GLOBALS.indexOf('--workspace-air:')
    const air = GLOBALS.slice(start, GLOBALS.indexOf(';', start))

    expect(air).not.toContain('168 255 62')
  })
})
