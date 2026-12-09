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
        isPriceVisible: true,
        listPrice: null,
        discount: 0,
        isApproximate: true,
        label: undefined,
      }),
    )

    expect(screen.getByText('≈ $1.50')).toBeTruthy()
  })
})
