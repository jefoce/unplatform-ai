// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { buttonContent } from '@/features/generator/generate/generate-button-content'

afterEach(cleanup)

describe('video panel price marker', () => {
  it('marks an enabled approximate price with the estimate marker', () => {
    render(
      buttonContent({
        isCompact: false,
        isBusy: false,
        isBlocked: false,
        price: 1.5,
        listPrice: null,
        isPriceVisible: true,
        isApproximate: true,
        label: undefined,
      }),
    )

    expect(screen.getByText('≈ $1.50')).toBeTruthy()
  })

  it('strikes the list price and keeps one estimate mark on the final price', () => {
    render(
      buttonContent({
        isCompact: false,
        isBusy: false,
        isBlocked: false,
        price: 0.3,
        listPrice: 0.5,
        isPriceVisible: true,
        isApproximate: true,
        label: undefined,
      }),
    )

    expect(screen.getByText('$0.50').className).toContain('line-through')
    expect(screen.getByText('≈ $0.30')).toBeTruthy()
    expect(screen.queryByText('≈ $0.50')).toBeNull()
  })
})
