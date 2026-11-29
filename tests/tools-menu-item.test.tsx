// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { Sparkles } from 'lucide-react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ToolsMenuItem } from '@/features/tools/tools-menu-item'

afterEach(() => {
  cleanup()
})

describe('tools menu item', () => {
  it('describes a disabled tool from a focusable wrapper', () => {
    render(
      <ToolsMenuItem
        value="upscale"
        demoTool="upscale"
        icon={<Sparkles aria-hidden />}
        label="Upscale"
        isDisabled
        reason="Requires a completed image"
        onSelect={vi.fn()}
      />,
    )

    const item = screen.getByRole('menuitem')
    const wrapper = item.parentElement

    expect(wrapper?.tabIndex).toBe(0)

    const describedBy = wrapper?.getAttribute('aria-describedby') ?? ''
    const reason = document.getElementById(describedBy)

    expect(reason?.textContent).toBe('Requires a completed image')
  })

  it('keeps an enabled tool plain and without a reason', () => {
    render(
      <ToolsMenuItem
        value="upscale"
        demoTool="upscale"
        icon={<Sparkles aria-hidden />}
        label="Upscale"
        isDisabled={false}
        reason={null}
        onSelect={vi.fn()}
      />,
    )

    expect(screen.getByRole('menuitem').getAttribute('aria-describedby')).toBeNull()
  })
})
