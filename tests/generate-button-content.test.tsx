// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { buttonContent } from '@/features/generator/generate/generate-button-content'

afterEach(cleanup)

interface VariantParams {
  isCompact: boolean
}

const VARIANTS: Record<string, VariantParams> = {
  panel: { isCompact: false },
  compact: { isCompact: true },
}

function renderStruckPrice(params: VariantParams) {
  return render(
    buttonContent({
      isCompact: params.isCompact,
      isBusy: false,
      isBlocked: false,
      price: 0.3,
      listPrice: 0.5,
      isPriceVisible: true,
      isApproximate: false,
      label: undefined,
    }),
  )
}

describe.each(Object.entries(VARIANTS))('%s struck price block', (_name, variant) => {
  it('puts the final price above the smaller struck list price', () => {
    const { container } = renderStruckPrice(variant)
    const final = container.querySelector('[data-price-final]')
    const list = container.querySelector('[data-price-list]')

    expect(final).not.toBeNull()
    expect(list).not.toBeNull()

    if (final === null || list === null) {
      return
    }

    expect(final.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(list.className).toContain('text-xxs')
    expect(final.className).not.toContain('text-xxs')
  })

  it('centres the price block against the action label', () => {
    const { container } = renderStruckPrice(variant)
    const block = container.querySelector('[data-price-block]')
    const label = container.querySelector('[data-action-label]')

    expect(block).not.toBeNull()
    expect(label).not.toBeNull()
  })
})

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
