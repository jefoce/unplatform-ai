// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { HistoryTile } from '@/features/history/list/HistoryTile'

import { ZOOM_DEFAULT } from '../src/core/constants'
import { imageItems } from '../src/lib/feed/output-items'
import { handleNoop } from './helpers/history'
import { imageRecord } from './helpers/image-record'
import { required } from './helpers/required'

const OUTPUT_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3302'

vi.mock('@/lib/api/images', () => {
  return {
    cancelImageRequest: vi.fn(),
    deleteImageOutput: vi.fn(async () => {}),
    deleteImageRecord: vi.fn(async () => {}),
    revealImageOutput: vi.fn(),
    setOutputFavorite: vi.fn(),
  }
})

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn() } }
})

afterEach(() => {
  cleanup()
})

describe('failed image tile details', () => {
  it('shows a mock provider failure with Reuse and Details holding the raw text', () => {
    const raw = 'Mock image failure'

    const [item] = imageItems(
      imageRecord({
        status: 'failed',
        outputs: [{ id: OUTPUT_ID, index: 0, status: 'failed', error: raw }],
      }),
    )

    render(
      <HistoryTile
        item={required(item, 'image item')}
        zoom={ZOOM_DEFAULT}
        onOpen={handleNoop}
        mediaWidth={0}
      />,
    )

    expect(screen.getByRole('button', { name: 'Reuse' })).not.toBeNull()
    expect(screen.getByText(raw)).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Details' }))

    expect(document.querySelector('pre')?.textContent).toContain(raw)
  })
})
