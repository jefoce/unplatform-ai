// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { previewMaxSideOf, previewRectOf } from '@/features/generator/generate/blur-preview-box'
import { BlurPreviewOverlay } from '@/features/generator/generate/BlurPreviewOverlay'
import type { BlurPreviewState } from '@/features/tools/blur-preview-state'

const PREVIEW: BlurPreviewState = {
  image: 'data:image/png;base64,preview',
  depth: null,
  focusDepth: null,
  isRunning: false,
  error: null,
  missingModelIds: [],
}

afterEach(() => {
  cleanup()
})

describe('blur preview rect', () => {
  it('spans the bar width with a 12 px gap above the bar', () => {
    const rect = previewRectOf({ barLeft: 280, barTop: 900, barWidth: 880, freeTop: 80 })

    expect(Math.abs(rect.left - 280)).toBeLessThanOrEqual(1)
    expect(Math.abs(rect.left + rect.width - 1160)).toBeLessThanOrEqual(1)
    expect(Math.abs(rect.top + rect.height - (900 - 12))).toBeLessThanOrEqual(1)
    expect(rect.top).toBe(80)
  })

  it('caps the render long side at 1024 device pixels', () => {
    const rect = previewRectOf({ barLeft: 0, barTop: 900, barWidth: 880, freeTop: 80 })

    expect(previewMaxSideOf(rect, 2)).toBe(1024)
    expect(previewMaxSideOf(rect, 1)).toBe(880)
  })
})

describe('blur preview overlay', () => {
  it('fills the fixed box with a contained image', () => {
    const rect = { left: 10, top: 20, width: 400, height: 300 }

    const { container } = render(
      <BlurPreviewOverlay rect={rect} preview={PREVIEW} hasAlpha={false} focus={null} />,
    )

    const overlay = container.ownerDocument.querySelector<HTMLElement>(
      '[data-blur-preview-overlay]',
    )

    const image = container.ownerDocument.querySelector<HTMLImageElement>(
      '[data-blur-bar-preview-image]',
    )

    expect(overlay?.style.left).toBe('10px')
    expect(overlay?.style.top).toBe('20px')
    expect(overlay?.style.width).toBe('400px')
    expect(overlay?.style.height).toBe('300px')
    expect(image?.className).toContain('object-contain')
  })
})
