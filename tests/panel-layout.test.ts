import { describe, expect, it } from 'vitest'

import { toolPanelClass, toolRunLabel } from '@/features/tools/panel-layout'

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

  it('uses the Generate verb only in the bar', () => {
    expect(toolRunLabel(undefined, 'Upscale')).toBe('Upscale')
    expect(toolRunLabel('panel', 'Upscale')).toBe('Upscale')
    expect(toolRunLabel('bar', 'Upscale')).toBe('Generate')
  })
})
