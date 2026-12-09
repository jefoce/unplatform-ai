import { describe, expect, it } from 'vitest'

import { compareBoxes } from './e2e/cases/landmarks.mjs'

interface Box {
  name: string
  x: number
  y: number
  width: number
  height: number
  pageWidth: number
}

const WIDTH = 2560

function fixtureBox(name: string, width: number): Box {
  return { name, x: 0, y: 0, width, height: 32, pageWidth: WIDTH }
}

describe('compareBoxes tolerance', () => {
  it('accepts a 2.5 px drift on generate-action', () => {
    const expected = fixtureBox('generate-action', 134.43)
    const drifted = { ...expected, width: 136.93 }

    expect(compareBoxes([drifted], [expected], WIDTH)).toEqual([])
  })

  it('fails a 30 px move on generate-action', () => {
    const expected = fixtureBox('generate-action', 134.43)
    const moved = { ...expected, width: 164.43 }
    const lines = compareBoxes([moved], [expected], WIDTH)

    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('width')
  })

  it('accepts a 15 px drift on image-controls up to the width bound', () => {
    const expected = fixtureBox('image-controls', 705.57)
    const drifted = { ...expected, width: 720.57 }

    expect(compareBoxes([drifted], [expected], WIDTH)).toEqual([])
  })

  it('fails a 16 px move on image-controls past the width bound', () => {
    const expected = fixtureBox('image-controls', 705.57)
    const moved = { ...expected, width: 721.57 }
    const lines = compareBoxes([moved], [expected], WIDTH)

    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('width')
  })

  it('keeps every other landmark at two px', () => {
    const expected = fixtureBox('image-workspace', 100)
    const moved = { ...expected, width: 103 }

    expect(compareBoxes([moved], [expected], WIDTH)).toHaveLength(1)
  })

  it('honors a recorded per-entry tolerance', () => {
    const expected = { ...fixtureBox('image-controls', 705.57), tolerance: 0.5 }
    const moved = { ...expected, width: 707 }

    expect(compareBoxes([moved], [expected], WIDTH)).toHaveLength(1)
  })
})
