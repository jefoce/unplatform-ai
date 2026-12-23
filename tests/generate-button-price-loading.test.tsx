// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { GenerateButton } from '@/features/shared/GenerateButton'

afterEach(cleanup)

const handleNoop = () => {}

describe('GenerateButton price loading', () => {
  it('hides a price error while the price is loading', () => {
    render(
      <GenerateButton
        variant="panel"
        onGenerate={handleNoop}
        isGenerating={false}
        isPriceLoading
        disabled
        error="Price unavailable"
        price={null}
      />,
    )

    const button = screen.getByRole('button')

    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(button.getAttribute('aria-busy')).toBe('true')
    expect(screen.queryByText('Price unavailable')).toBeNull()
  })
})
