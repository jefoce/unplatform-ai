// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { GenerateButton } from '@/features/generator/generate/GenerateButton'

afterEach(cleanup)

const handleNoop = () => {}

describe('tool GenerateButton', () => {
  it('reads Generate and hides the cancel while idle', () => {
    render(
      <GenerateButton
        variant="compact"
        onGenerate={handleNoop}
        isGenerating={false}
        isPriceLoading={false}
        disabled={false}
        price={null}
        demo={{ tool: true }}
      />,
    )

    const [button] = screen.getAllByRole('button')

    expect(screen.getByText('Generate').className).toContain('uppercase')
    expect(screen.queryByText('Upscale')).toBeNull()
    expect(screen.queryByText('Cancel')).toBeNull()
    expect(button?.hasAttribute('data-tool-bar-primary')).toBe(true)
    expect(screen.queryByText('Price unavailable')).toBeNull()
  })

  it('stays Generate and enabled while a run is active', () => {
    render(
      <GenerateButton
        variant="panel"
        onGenerate={handleNoop}
        isGenerating
        isPriceLoading={false}
        disabled={false}
        price={null}
        demo={{ tool: true }}
      />,
    )

    const [button] = screen.getAllByRole('button')

    expect(screen.getByText('Generate')).toBeTruthy()
    expect(screen.queryByText('Cancel')).toBeNull()
    expect(button?.hasAttribute('disabled')).toBe(false)
  })

  it('shows a paid engine price like a model', () => {
    const { container } = render(
      <GenerateButton
        variant="compact"
        onGenerate={handleNoop}
        isGenerating={false}
        isPriceLoading={false}
        disabled={false}
        price={0.05}
        priceFlags={{ isVisible: true }}
        demo={{ tool: true }}
      />,
    )

    expect(container.querySelector('[data-price-final]')?.textContent).toBe('$0.05')
  })
})
