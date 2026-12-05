import { describe, expect, it } from 'vitest'

import { formatColorFlags } from './e2e/lib/color-flags.mjs'

const FLAGS = [
  {
    kind: 'fill',
    property: 'background',
    color: '1,2,3',
    element: { name: 'div', label: 'first', className: 'a' },
  },
  {
    kind: 'text',
    property: 'color',
    color: '4,5,6',
    element: { name: 'span', label: 'second', className: 'b' },
  },
]

describe('color flag formatter', () => {
  it('keeps every flag on the first line so the runner prints all of them', () => {
    const message = formatColorFlags('mask', FLAGS)

    expect(message.split('\n')).toHaveLength(1)
    expect(message).toContain('mask color flags:')
    expect(message).toContain('first')
    expect(message).toContain('second')
    expect(message).toContain('rgb(4,5,6)')
  })
})
