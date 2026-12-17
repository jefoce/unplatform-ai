import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const GLOBALS = fs.readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8')

const LIQUID = fs.readFileSync(
  path.join(process.cwd(), 'src/features/image-generator/LiquidGenerate.tsx'),
  'utf8',
)

function block(name: string): string {
  const start = GLOBALS.indexOf(`@utility ${name} {`)

  if (start < 0) {
    throw new Error(`Missing @utility ${name}`)
  }

  const end = GLOBALS.indexOf('\n}', start)

  return GLOBALS.slice(start, end)
}

describe('field glass', () => {
  it('keeps the field free of the old bloom layers', () => {
    expect(GLOBALS).not.toContain('liquid-blend')
    expect(GLOBALS).not.toContain('data-liquid-blend')
    expect(LIQUID).not.toContain('blendRef')
    expect(LIQUID).not.toContain('data-liquid-blend')
  })

  it('keeps the glass fill and rim the chips use', () => {
    expect(block('liquid-fill')).toContain('#liquid-fill-gradient')
    expect(block('liquid-rim')).toContain('--liquid-rim')
  })

  it('keeps the workspace air free of accent', () => {
    const start = GLOBALS.indexOf('--workspace-air:')
    const air = GLOBALS.slice(start, GLOBALS.indexOf(';', start))

    expect(air).not.toContain('168 255 62')
  })
})
