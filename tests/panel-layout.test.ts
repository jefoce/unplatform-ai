import { describe, expect, it } from 'vitest'

import { toolPanelClass } from '@/features/tools/panel-layout'

describe('tool panel layout', () => {
  it('defaults to the panel classes', () => {
    expect(toolPanelClass({ layout: undefined, panel: 'w-72 space-y-2' })).toBe('w-72 space-y-2')
  })

  it('keeps the panel classes in the panel layout', () => {
    expect(toolPanelClass({ layout: 'panel', panel: 'w-72 space-y-2' })).toBe('w-72 space-y-2')
  })

  it('switches to the compact bar classes', () => {
    expect(toolPanelClass({ layout: 'bar', panel: 'w-72 space-y-2' })).toBe(
      'flex flex-wrap items-center gap-3',
    )
  })
})
