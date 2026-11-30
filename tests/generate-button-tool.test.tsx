// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { GenerateButton } from '@/features/generator/generate/GenerateButton'

afterEach(cleanup)

const handleNoop = () => {}

describe('tool GenerateButton', () => {
  it('shows the tool verb and hides the cancel while idle', () => {
    render(
      <GenerateButton
        variant="compact"
        onGenerate={handleNoop}
        isGenerating={false}
        isPriceLoading={false}
        disabled={false}
        price={null}
        demo={{
          tool: {
            label: 'Upscale',
            activityText: 'Upscale',
            isRunning: false,
            isFailed: false,
            cancel: handleNoop,
            dismiss: handleNoop,
          },
        }}
      />,
    )

    const [button] = screen.getAllByRole('button')

    expect(screen.getByText('Upscale').className).not.toContain('uppercase')
    expect(screen.queryByText('Cancel')).toBeNull()
    expect(button?.hasAttribute('data-tool-bar-primary')).toBe(true)
    expect(screen.queryByText('Price unavailable')).toBeNull()
  })

  it('shows the live activity text and cancels the running tool', () => {
    const cancel = vi.fn()

    render(
      <GenerateButton
        variant="panel"
        onGenerate={handleNoop}
        isGenerating
        isPriceLoading={false}
        disabled={false}
        price={null}
        demo={{
          tool: {
            label: 'Upscale',
            activityText: 'Upscale 40%',
            isRunning: true,
            isFailed: false,
            cancel,
            dismiss: handleNoop,
          },
        }}
      />,
    )

    expect(screen.getByText('Upscale 40%')).toBeTruthy()

    fireEvent.click(screen.getByText('Cancel'))

    expect(cancel).toHaveBeenCalledOnce()
  })
})
