// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { UpscaleSummary } from '@/features/tools/upscale-summary'

afterEach(cleanup)

describe('upscale summary progress', () => {
  it('shows no bar until the engine reports progress', () => {
    render(<UpscaleSummary resultSize={null} priceUsd={null} isRunning progress={null} />)

    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('shows the bar for a real percent', () => {
    render(<UpscaleSummary resultSize={null} priceUsd={null} isRunning progress={40} />)

    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40')
  })
})
