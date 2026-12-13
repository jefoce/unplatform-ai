// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { MaskRunRunning } from '@/features/history/list/MaskRunRunning'

import { imageItem } from './helpers/image-details-fixture'

const RUN_ID = '55555555-5555-4555-8555-555555555555'

afterEach(cleanup)

describe('mask run source overlay', () => {
  it('sits at the bottom with the price above the pill and a cancel control', () => {
    const item = {
      ...imageItem(),
      maskRun: { id: RUN_ID, isFailed: false, estimatedUsd: 0.02 },
    }

    render(<MaskRunRunning item={item} poster="thumb.png" radius="rounded-lg" />)

    const overlay = document.querySelector('[data-mask-run="running"]')

    if (overlay === null) {
      throw new Error('missing running overlay')
    }

    const status = overlay.querySelector('[data-status-label]')
    const price = overlay.querySelector('[data-run-price]')
    const row = overlay.querySelector('[data-run-row]')
    const cancel = screen.getByRole('button', { name: 'Cancel mask edit' })

    expect(status?.textContent).toContain('Generating')
    expect(price?.textContent).toContain('$0.02')
    expect(price?.className).toContain('text-xxs')
    expect(price?.className).toContain('text-fg-2')
    expect(row?.contains(price)).toBe(false)
    expect(row?.previousElementSibling).toBe(price)
    expect(overlay.querySelector('.bottom-4')).not.toBeNull()
    expect(overlay.querySelector('.inset-x-4')).not.toBeNull()
    expect(cancel.className).toContain('ml-auto')
    expect(cancel.className).toContain('h-8')
    expect(status?.parentElement?.className).toContain('h-8')
  })
})
