// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { MaskRunRunning } from '@/features/history/list/MaskRunRunning'

import { imageItem } from './helpers/image-details-fixture'

const RUN_ID = '55555555-5555-4555-8555-555555555555'

afterEach(cleanup)

describe('mask run source overlay', () => {
  it('sits at the bottom with the price and a cancel control', () => {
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

    expect(status?.textContent).toContain('Generating')
    expect(overlay.querySelector('[data-price-pill]')?.textContent).toContain('$0.02')
    expect(overlay.querySelector('.bottom-2')).not.toBeNull()
    expect(overlay.querySelector('.top-2')).toBeNull()
    expect(overlay.querySelector('.top-3')).toBeNull()
    expect(screen.getByRole('button', { name: 'Cancel mask edit' })).toBeDefined()
  })
})
