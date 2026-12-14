// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { OptionRow } from '@/features/tools/option-row'

afterEach(cleanup)

function noop(): void {}

describe('option row check column', () => {
  it('keeps the check slot in every row and hides only the mark', () => {
    const { container } = render(
      <OptionRow selected={false} onSelect={noop} title="Faces" subtitle="Repairs faces" />,
    )

    const slot = container.querySelector('[data-option-check]')
    const mark = slot?.querySelector('svg')

    expect(slot?.className).toContain('size-3.5')
    expect(mark?.getAttribute('class')).toContain('invisible')
  })

  it('shows the mark inside the same slot when selected', () => {
    const { container } = render(
      <OptionRow selected onSelect={noop} title="Faces" subtitle="Repairs faces" />,
    )

    const slot = container.querySelector('[data-option-check]')
    const mark = slot?.querySelector('svg')

    expect(slot?.className).toContain('size-3.5')
    expect(mark?.getAttribute('class')).not.toContain('invisible')
  })
})
