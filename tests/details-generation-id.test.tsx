// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { DetailsPanel } from '@/features/history/details/DetailsPanel'
import type * as NotifyModule from '@/lib/notify'

import { imageItem } from './helpers/image-details-fixture'

const copyText = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('@/lib/notify', async (importOriginal) => {
  const actual = await importOriginal<typeof NotifyModule>()

  return { ...actual, copyText }
})

afterEach(() => {
  cleanup()
  copyText.mockReset()
})

describe('details generation id', () => {
  it('shows the id from the cost usage and copies it', () => {
    const item = imageItem({
      usage: {
        generationId: 'gen-123',
        inputTextTokens: 66,
        inputImageTokens: 4095,
        outputImageTokens: 408,
        reportedCostUsd: 0.045725,
      },
    })

    render(<DetailsPanel item={item} />)

    const row = screen.getByTitle('Copy generation ID')

    expect(row.textContent).toContain('gen-123')

    fireEvent.click(row)

    expect(copyText).toHaveBeenCalledWith('gen-123', 'Generation ID copied')
  })

  it('hides the id when the record has no usage', () => {
    render(<DetailsPanel item={imageItem()} />)

    expect(screen.queryByTitle('Copy generation ID')).toBeNull()
  })
})
