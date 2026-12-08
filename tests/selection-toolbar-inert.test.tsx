// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SelectionToolbar } from '@/features/history/selection/SelectionToolbar'
import { ALL_ENABLED_TOOLS } from '@/features/tools/tool-menu-items'

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

interface ToolbarParams {
  isActive: boolean
}

function renderToolbar(params: ToolbarParams): HTMLElement {
  const result = render(
    <SelectionToolbar
      isActive={params.isActive}
      count={2}
      kind="video"
      stack={[]}
      byId={new Map()}
      completedCount={1}
      isBusy={false}
      canReference={false}
      referenceReason={null}
      canUpscale={false}
      upscaleItems={[]}
      toolAvailability={ALL_ENABLED_TOOLS}
      onTool={vi.fn()}
      onReference={vi.fn()}
      onDownload={vi.fn()}
      onDelete={vi.fn()}
      onClear={vi.fn()}
    />,
  )

  const toolbar = result.container.querySelector<HTMLElement>('[role="toolbar"]')

  if (toolbar === null) {
    throw new Error('Missing toolbar')
  }

  return toolbar
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('SelectionToolbar', () => {
  it('takes the hidden toolbar out of reach', () => {
    const toolbar = renderToolbar({ isActive: false })
    const buttons = [...toolbar.querySelectorAll('button')]

    expect(toolbar.hasAttribute('inert')).toBe(true)
    expect(buttons.length).toBeGreaterThan(0)

    for (const button of buttons) {
      expect(button.closest('[inert]')).toBe(toolbar)
    }
  })

  it('disables the image tools for a video selection', () => {
    renderToolbar({ isActive: true })

    expect(screen.getByRole('button', { name: 'Upscale' })).toHaveProperty('disabled', true)
    expect(screen.getByRole('button', { name: 'Reference' })).toHaveProperty('disabled', true)
  })

  it('keeps the visible toolbar tabbable', () => {
    const toolbar = renderToolbar({ isActive: true })

    expect(toolbar.hasAttribute('inert')).toBe(false)

    for (const button of toolbar.querySelectorAll('button')) {
      expect(button.closest('[inert]')).toBeNull()
    }
  })

  it('keeps labels on one line and bounds the bar to the history width', () => {
    const toolbar = renderToolbar({ isActive: true })

    expect(toolbar.className).toContain('max-w-[calc(100%-2rem)]')
    expect(toolbar.className).toContain('overflow-x-auto')

    for (const button of toolbar.querySelectorAll('button')) {
      expect(button.className).toContain('whitespace-nowrap')
    }
  })

  it('shows Download without a count and no Remove BG button', () => {
    renderToolbar({ isActive: true })

    expect(screen.queryByRole('button', { name: 'Remove BG' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Download' })).toBeDefined()
  })

  it('builds the Tools menu from the video registry', () => {
    renderToolbar({ isActive: true })

    fireEvent.click(screen.getByRole('button', { name: 'Selection tools' }))

    const labels = screen.getAllByRole('menuitem').map((item) => {
      return item.textContent
    })

    expect(labels).toEqual(['Upscale', 'Remove background', 'Smooth motion'])
  })

  it('closes the Tools menu after a pick', () => {
    renderToolbar({ isActive: true })

    fireEvent.click(screen.getByRole('button', { name: 'Selection tools' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Smooth motion' }))

    expect(screen.queryAllByRole('menuitem')).toHaveLength(0)
  })
})
