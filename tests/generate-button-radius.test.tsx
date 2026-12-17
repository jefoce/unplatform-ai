// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { GenerateButton } from '@/features/generator/generate/GenerateButton'

afterEach(cleanup)

const handleNoop = () => {}

function classOf(variant: 'panel' | 'compact'): string {
  const { container } = render(
    <GenerateButton
      variant={variant}
      onGenerate={handleNoop}
      isGenerating={false}
      isPriceLoading={false}
      disabled={false}
      price={null}
    />,
  )

  const button = container.querySelector('button')

  if (button === null) {
    throw new Error('The generate button is missing')
  }

  return button.className
}

describe('generate button radius', () => {
  it('gives the compact bar button the baseline Generate control radius', () => {
    const className = classOf('compact')

    expect(className).toContain('rounded-control')
    expect(className).not.toContain('rounded-action')
  })

  it('gives the panel button the same control radius', () => {
    const className = classOf('panel')

    expect(className).toContain('rounded-control')
    expect(className).not.toContain('rounded-action')
  })
})
