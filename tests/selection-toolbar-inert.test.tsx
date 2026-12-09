// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { builtinModelName } from '@/core/models/model-names'
import { DEFAULT_MODEL_ID_BY_ROLE } from '@/core/models/model-types'
import { SelectionToolbar } from '@/features/history/selection/SelectionToolbar'
import { upscaleTitle } from '@/features/history/selection/SelectionToolbarActions'
import { upscaleBlockReason } from '@/features/history/selection/use-batch-tools'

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
      upscaleReason={null}
      upscaleItems={[]}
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

  it('shows the fixed batch actions in order', () => {
    const toolbar = renderToolbar({ isActive: true })

    const labels = [...toolbar.querySelectorAll('button')].map((button) => {
      return button.getAttribute('aria-label') ?? (button.textContent ?? '').trim()
    })

    expect(labels).toEqual([
      'Reference',
      'Upscale',
      'Download',
      'Delete selected videos',
      'Clear selection',
    ])
  })
})

describe('upscale title', () => {
  it('uses the upscalable count when enabled', () => {
    expect(upscaleTitle({ canUpscale: true, upscaleCount: 1, reason: null })).toBe(
      'Upscale 1 selected images',
    )
  })

  it('names the missing model when no upscale source is available', () => {
    const reason = upscaleBlockReason({
      count: 2,
      upscaleCount: 0,
      hasSource: false,
      isAllImages: true,
    })

    const modelName = builtinModelName(DEFAULT_MODEL_ID_BY_ROLE.upscale)

    expect(reason).toContain(modelName)
    expect(upscaleTitle({ canUpscale: false, upscaleCount: 0, reason })).toBe(reason)
  })
})
