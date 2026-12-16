import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { file } from './helpers/docs-tables'

const development = fs.readFileSync(file('docs/DEVELOPMENT.md'), 'utf8')
const changelog = fs.readFileSync(file('CHANGELOG.md'), 'utf8')

function tableAfter(markdown: string, heading: string): string[][] {
  const lines = markdown.split(/\r?\n/)

  const start = lines.findIndex((line) => {
    return line.trim() === heading
  })

  if (start === -1) {
    throw new Error(`Missing heading: ${heading}`)
  }

  const rows: string[][] = []

  for (const line of lines.slice(start + 1)) {
    const trimmed = line.trim()

    if (!trimmed.startsWith('|')) {
      if (rows.length > 0) {
        break
      }

      continue
    }

    rows.push(
      trimmed
        .slice(1, -1)
        .split('|')
        .map((cell) => {
          return cell.trim().replaceAll('`', '')
        }),
    )
  }

  return rows
    .filter((cells) => {
      return !cells.every((cell) => {
        return /^:?-{3,}:?$/.test(cell)
      })
    })
    .slice(1)
}

describe('development known limits', () => {
  it('pins the five matting and five smooth motion plateau', () => {
    expect(tableAfter(development, '### Repeated runs')).toEqual([
      ['Before any run', '', '126'],
      ['Matting 1', '574', '569'],
      ['Matting 2', '722', '716'],
      ['Matting 3', '783', '766'],
      ['Matting 4', '809', '798'],
      ['Matting 5', '895', '877'],
      ['Smooth motion 1', '902', '902'],
      ['Smooth motion 2', '977', '977'],
      ['Smooth motion 3', '1025', '1025'],
      ['Smooth motion 4', '1060', '1060'],
      ['Smooth motion 5', '1078', '1078'],
      ['30 s after the last', '', '1078'],
    ])
  })

  it('pins the flat 30 s sample', () => {
    expect(development).toContain('the 30 s sample is flat at the last value')
  })

  it('pins the 300-frame peaks', () => {
    expect(development).toContain(
      'On a 30 fps 10 s clip (300 frames) a single run peaked at 707 MB for smooth motion and 795 MB for matting.',
    )
  })

  it('pins the about 1.1 GB changelog line', () => {
    expect(changelog).toContain(
      'After several long video tool runs, the app keeps up to about 1.1 GB of memory until restart.',
    )
  })
})
