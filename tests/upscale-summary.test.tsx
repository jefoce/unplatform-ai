// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { UpscaleSummary } from '@/features/tools/upscale-summary'

afterEach(cleanup)

describe('upscale summary', () => {
  it('draws no run progress in the panel', () => {
    render(<UpscaleSummary resultSize={null} priceUsd={null} />)

    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
  })
})
