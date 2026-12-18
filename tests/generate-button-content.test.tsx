// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { buttonContent, priceHint } from '@/features/generator/generate/generate-button-content'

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
    }),
  )
}

describe.each(Object.entries(VARIANTS))('%s price line', (_name, variant) => {
  it('puts the struck list before the final price at one size', () => {
    const { container } = renderStruckPrice(variant)
    const final = container.querySelector('[data-price-final]')
    const list = container.querySelector('[data-price-list]')
    const block = container.querySelector('[data-price-block]')

    expect(final).not.toBeNull()
    expect(list).not.toBeNull()
    expect(block).not.toBeNull()

    if (final === null || list === null || block === null) {
      return
    }

    expect(final.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    expect(list.className).toContain('line-through')
    expect(list.className).not.toContain('text-xxs')
    expect(final.className).not.toContain('text-xxs')
    expect(block.className).not.toContain('flex-col')
  })

  it('writes the action label in capitals', () => {
    const { container } = renderStruckPrice(variant)
    const label = container.querySelector('[data-action-label]')

    expect(label?.className).toContain('uppercase')
    expect(label?.textContent).toBe('Generate')
  })

  it('keeps the compact struck price behind the price-list container token', () => {
    const { container } = renderStruckPrice(variant)
    const list = container.querySelector('[data-price-list]')
    const hasContainerClass = list?.className.includes('@max-price-list:hidden') === true

    expect(hasContainerClass).toBe(variant.isCompact)
  })
})

describe('price formatting', () => {
  it('never writes an estimate mark on the button', () => {
    render(
      buttonContent({
        isCompact: false,
        isBusy: false,
        isBlocked: false,
        price: 1.5,
        listPrice: null,
        isPriceVisible: true,
      }),
    )

    expect(screen.getByText('$1.50')).toBeTruthy()
    expect(screen.queryByText(/≈/u)).toBeNull()
  })

  it('uses the estimate mark when the quote is approximate', () => {
    render(
      buttonContent({
        isCompact: false,
        isBusy: false,
        isBlocked: false,
        price: 1.5,
        listPrice: null,
        isPriceVisible: true,
        isApproximate: true,
      }),
    )

    expect(screen.getByText('≈ $1.50')).toBeTruthy()
  })

  it('keeps one final price beside the struck list', () => {
    render(
      buttonContent({
        isCompact: false,
        isBusy: false,
        isBlocked: false,
        price: 0.3,
        listPrice: 0.5,
        isPriceVisible: true,
      }),
    )

    expect(screen.getByText('$0.50').className).toContain('line-through')
    expect(screen.getAllByText('$0.30')).toHaveLength(1)
  })
})

describe('priceHint', () => {
  it('labels a learned estimate', () => {
    expect(
      priceHint({
        isPriceLoading: false,
        price: 0.5,
        isPriceUnknown: false,
        isLearned: true,
      }),
    ).toBe('Based on your last run')
  })

  it('keeps the unknown label for an unknown price', () => {
    expect(
      priceHint({
        isPriceLoading: false,
        price: null,
        isPriceUnknown: true,
        isLearned: false,
      }),
    ).toBe('Price unknown')
  })
})
