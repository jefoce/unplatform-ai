// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { GenerateButton } from '@/features/generator/generate/GenerateButton'
import { ACCENT_BUTTON_CLASSES, ACCENT_DISABLED_CLASSES } from '@/ui/accent-button'

afterEach(cleanup)

const handleNoop = () => {}

const VARIANTS = ['panel', 'compact'] as const

interface DisabledParams {
  variant: (typeof VARIANTS)[number]
}

function disabledButton(params: DisabledParams) {
  return (
    <GenerateButton
      variant={params.variant}
      onGenerate={handleNoop}
      isGenerating={false}
      isPriceLoading={false}
      disabled
      error="Prompt is required"
      price={null}
    />
  )
}

describe.each(VARIANTS)('%s GenerateButton disabled state', (variant) => {
  it('uses the shared disabled surface and shows the reason', async () => {
    render(disabledButton({ variant }))

    const button = screen.getByRole('button')

    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(button.className).toContain(ACCENT_DISABLED_CLASSES)
    expect(button.parentElement?.tagName).toBe('SPAN')

    fireEvent.focus(button)

    const tooltip = await screen.findByRole('tooltip')

    // The reason opens above the action so the viewport never clips it.
    expect(tooltip.getAttribute('data-side')).toBe('top')
    expect(tooltip.textContent).toBe('Prompt is required')
  })

  it('uses one opaque disabled fill without a gradient or opacity', () => {
    expect(ACCENT_DISABLED_CLASSES).toContain('bg-accent-disabled')
    expect(ACCENT_DISABLED_CLASSES).toContain('text-accent-disabled-fg')
    expect(ACCENT_DISABLED_CLASSES).not.toContain('bg-linear')
    expect(ACCENT_DISABLED_CLASSES).not.toContain('from-')
    expect(ACCENT_DISABLED_CLASSES).not.toContain('opacity-')
    expect(ACCENT_DISABLED_CLASSES).toContain('transition-none')
  })

  it('paints the disabled fill above the prompt field', () => {
    expect(ACCENT_DISABLED_CLASSES).toContain('relative')
  })

  it('disables while the price is loading and describes the wait', async () => {
    render(
      <GenerateButton
        variant={variant}
        onGenerate={handleNoop}
        isGenerating={false}
        isPriceLoading
        disabled={false}
        price={null}
      />,
    )

    const button = screen.getByRole('button')
    const hint = screen.getByText('Getting price')

    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(button.className).toContain(ACCENT_DISABLED_CLASSES)
    expect(button.getAttribute('aria-describedby')).toBe(hint.id)

    fireEvent.focus(button)

    expect((await screen.findByRole('tooltip')).textContent).toBe('Getting price')
  })

  it('disables when the price is missing and describes why', async () => {
    render(
      <GenerateButton
        variant={variant}
        onGenerate={handleNoop}
        isGenerating={false}
        isPriceLoading={false}
        disabled={false}
        price={null}
      />,
    )

    const button = screen.getByRole('button')
    const hint = screen.getByText('Price unavailable')

    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(button.className).toContain(ACCENT_DISABLED_CLASSES)
    expect(button.getAttribute('aria-describedby')).toBe(hint.id)

    fireEvent.focus(button)

    expect((await screen.findByRole('tooltip')).textContent).toBe('Price unavailable')
  })
})

describe('variant sizes', () => {
  it('keeps the full-width panel height for video', () => {
    render(
      <GenerateButton
        variant="panel"
        onGenerate={handleNoop}
        isGenerating={false}
        isPriceLoading={false}
        disabled={false}
        price={1.5}
      />,
    )

    const button = screen.getByRole('button')

    expect(button.className).toContain('h-12')
    expect(button.className).toContain('w-full')
  })

  it('keeps the chip height and minimum width for images', () => {
    render(
      <GenerateButton
        variant="compact"
        onGenerate={handleNoop}
        isGenerating={false}
        isPriceLoading={false}
        disabled={false}
        price={0.02}
      />,
    )

    const button = screen.getByRole('button')

    expect(button.className).toContain('h-12.5')
    expect(button.className).toContain('min-w-8')
  })
})

describe('panel GenerateButton', () => {
  it('disables and shows a spinner while the estimate loads', () => {
    render(
      <GenerateButton
        variant="panel"
        onGenerate={handleNoop}
        isGenerating={false}
        isPriceLoading
        disabled={false}
        price={1.5}
      />,
    )

    const button = screen.getByRole('button')

    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(button.getAttribute('aria-busy')).toBe('true')
    expect(button.className).toContain('bg-accent-disabled')
    expect(screen.getByRole('status').className).toContain('border-t-accent-disabled-fg')
    expect(screen.queryByText('$1.50')).toBeNull()
    expect(screen.getByText('Getting price')).toBeTruthy()
  })

  it('keeps the validation reason ahead of the price hint', async () => {
    render(
      <GenerateButton
        variant="panel"
        onGenerate={handleNoop}
        isGenerating={false}
        isPriceLoading
        disabled
        error="Prompt is required"
        price={1.5}
      />,
    )

    const button = screen.getByRole('button')

    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(button.getAttribute('aria-busy')).toBe('true')
    expect(screen.queryByText('≈ $1.50')).toBeNull()
    expect(screen.queryByText('25% off')).toBeNull()
    expect(screen.getByText('Getting price')).toBeTruthy()

    fireEvent.focus(button)

    expect((await screen.findByRole('tooltip')).textContent).toBe('Prompt is required')
  })

  it('shows the final estimate without the discount marker when idle', () => {
    const { container } = render(
      <GenerateButton
        variant="panel"
        onGenerate={handleNoop}
        isGenerating={false}
        isPriceLoading={false}
        disabled={false}
        price={1.5}
      />,
    )

    expect(screen.getByText('$1.50')).toBeTruthy()
    expect(screen.queryByText('$2.00')).toBeNull()
    expect(screen.queryByText(/% off/)).toBeNull()
    expect(container.querySelector('.line-through')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('renders without the sparkle icon', () => {
    const { container } = render(
      <GenerateButton
        variant="panel"
        onGenerate={handleNoop}
        isGenerating={false}
        isPriceLoading={false}
        disabled={false}
        price={1.5}
      />,
    )

    expect(container.querySelector('.lucide-sparkles')).toBeNull()
  })
})

describe('compact GenerateButton', () => {
  it('shows the estimate number without the estimate marker', () => {
    render(
      <GenerateButton
        variant="compact"
        onGenerate={handleNoop}
        isGenerating={false}
        isPriceLoading={false}
        disabled
        error="Prompt is required"
        price={0.02}
      />,
    )

    expect(screen.getByText('$0.02')).toBeTruthy()
    expect(screen.queryByText('≈ $0.02')).toBeNull()
    expect(screen.getByText('Generate').className).toContain('uppercase')
    expect(screen.getByRole('button').className).toContain('text-xs')
  })

  it('spins while submitting', () => {
    render(
      <GenerateButton
        variant="compact"
        onGenerate={handleNoop}
        isGenerating
        isPriceLoading={false}
        disabled={false}
        price={0.02}
      />,
    )

    const button = screen.getByRole('button')

    expect(button.getAttribute('aria-busy')).toBe('true')
    expect(button.className).toContain('bg-accent-disabled')
    expect(button.className).not.toContain('accent-surface')
    expect(screen.getByRole('status').className).toContain('border-t-accent-disabled-fg')
  })
})

describe('accent surface', () => {
  it('keeps the shared accent class list', () => {
    expect(ACCENT_BUTTON_CLASSES).toMatchInlineSnapshot(
      `"accent-surface text-on-accent active:scale-[0.97]"`,
    )
  })

  it('adds no accent surface to the disabled button', () => {
    render(disabledButton({ variant: 'panel' }))

    const button = screen.getByRole('button')

    expect(button.className).not.toContain('accent-surface')
  })
})
