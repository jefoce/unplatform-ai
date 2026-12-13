// @vitest-environment jsdom
import { readFileSync } from 'node:fs'

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { MaskRunFailed } from '@/features/history/list/MaskRunFailed'
import { MaskRunRunning } from '@/features/history/list/MaskRunRunning'

import { imageItem } from './helpers/image-details-fixture'

const RUN_ID = '55555555-5555-4555-8555-555555555555'

const PRICE_FILES = [
  'src/features/history/list/MaskRunRunning.tsx',
  'src/features/history/details/EditStripRunPrice.tsx',
]

afterEach(cleanup)

describe('mask run source overlay', () => {
  it('sits at the bottom with the price above the pill and a grace cancel control', () => {
    const item = {
      ...imageItem(),
      maskRun: {
        id: RUN_ID,
        isFailed: false,
        estimatedUsd: 0.02,
        graceNotBefore: new Date(Date.now() + 5000).toISOString(),
      },
    }

    render(<MaskRunRunning item={item} poster="thumb.png" radius="rounded-lg" />)

    const overlay = document.querySelector('[data-mask-run="running"]')

    if (overlay === null) {
      throw new Error('missing running overlay')
    }

    const status = overlay.querySelector('[data-status-label]')
    const price = overlay.querySelector('[data-run-price]')
    const row = overlay.querySelector('[data-run-row]')
    const cancel = screen.getByRole('button', { name: /Cancel sending/ })

    expect(status?.textContent).toContain('Generating')
    expect(price?.textContent).toBe('≈ $0.02')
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

  it('drops the cancel control once the grace window closed', () => {
    const item = {
      ...imageItem(),
      maskRun: {
        id: RUN_ID,
        isFailed: false,
        estimatedUsd: 0.02,
        graceNotBefore: new Date(Date.now() - 1000).toISOString(),
      },
    }

    render(<MaskRunRunning item={item} poster="thumb.png" radius="rounded-lg" />)

    expect(screen.queryByRole('button', { name: /Cancel/ })).toBeNull()
  })

  it('shows one estimate marker in the failed retry text', async () => {
    render(<MaskRunFailed badge={{ id: RUN_ID, isFailed: true, estimatedUsd: 0.02 }} radius="" />)

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    const description = await screen.findByText('Retry this mask edit for about $0.02?')

    expect(description.textContent).not.toContain('about ≈')
  })

  it('never prefixes a formatEstimate call with its own marker', () => {
    for (const file of PRICE_FILES) {
      const source = readFileSync(file, 'utf8')

      expect(source).not.toContain('≈ ${formatEstimate')
    }
  })
})
