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

describe('compareBoxes anchored landmarks', () => {
  it('ignores width drift on generate-action while the right edge holds', () => {
    const expected = fixtureBox('generate-action', 134.43)
    const drifted = { ...expected, x: -2.5, width: 136.93 }

    expect(compareBoxes([drifted], [expected], WIDTH)).toEqual([])
  })

  it('fails a 30 px right edge move on generate-action', () => {
    const expected = fixtureBox('generate-action', 134.43)
    const moved = { ...expected, x: 30 }
    const lines = compareBoxes([moved], [expected], WIDTH)

    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('right')
  })

  it('fails a 30 px vertical move on generate-action', () => {
    const expected = fixtureBox('generate-action', 134.43)
    const moved = { ...expected, y: 30 }

    expect(compareBoxes([moved], [expected], WIDTH)).toHaveLength(1)
  })

  it('fails a 30 px height change on generate-action', () => {
    const expected = fixtureBox('generate-action', 134.43)
    const moved = { ...expected, height: 62 }

    expect(compareBoxes([moved], [expected], WIDTH)).toHaveLength(1)
  })

  it('ignores width drift on image-controls while the left edge holds', () => {
    const expected = fixtureBox('image-controls', 705.57)
    const drifted = { ...expected, width: 720.57 }

    expect(compareBoxes([drifted], [expected], WIDTH)).toEqual([])
  })

  it('fails a 30 px left edge move on image-controls', () => {
    const expected = fixtureBox('image-controls', 705.57)
    const moved = { ...expected, x: 30 }
    const lines = compareBoxes([moved], [expected], WIDTH)

    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('x')
  })

  it('fails a 30 px vertical move on image-controls', () => {
    const expected = fixtureBox('image-controls', 705.57)
    const moved = { ...expected, y: 30 }

    expect(compareBoxes([moved], [expected], WIDTH)).toHaveLength(1)
  })

  it('fails a 30 px height change on image-controls', () => {
    const expected = fixtureBox('image-controls', 705.57)
    const moved = { ...expected, height: 62 }

    expect(compareBoxes([moved], [expected], WIDTH)).toHaveLength(1)
  })
})

describe('compareBoxes default tolerance', () => {
  it('keeps another landmark at two px on width', () => {
    const expected = fixtureBox('image-workspace', 100)
    const moved = { ...expected, width: 103 }

    expect(compareBoxes([moved], [expected], WIDTH)).toHaveLength(1)
  })

  it('keeps another landmark at two px on x, y and height', () => {
    const expected = fixtureBox('image-workspace', 100)

    expect(compareBoxes([{ ...expected, x: 3 }], [expected], WIDTH)).toHaveLength(1)
    expect(compareBoxes([{ ...expected, y: 3 }], [expected], WIDTH)).toHaveLength(1)
    expect(compareBoxes([{ ...expected, height: 35 }], [expected], WIDTH)).toHaveLength(1)
  })

  it('honors a recorded per-entry tolerance', () => {
    const expected = { ...fixtureBox('image-workspace', 100), tolerance: 5 }

    expect(compareBoxes([{ ...expected, x: 4 }], [expected], WIDTH)).toEqual([])
    expect(compareBoxes([{ ...expected, x: 6 }], [expected], WIDTH)).toHaveLength(1)
  })
})
