// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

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

  it('stays the tool verb and enabled while a run is active', () => {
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
          },
        }}
      />,
    )

    const [button] = screen.getAllByRole('button')

    expect(screen.getByText('Upscale')).toBeTruthy()
    expect(screen.queryByText('Cancel')).toBeNull()
    expect(button?.hasAttribute('disabled')).toBe(false)
  })
})
