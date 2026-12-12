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
  it('gives a compact bar button only the action radius', () => {
    const className = classOf('compact')

    expect(className).toContain('rounded-action')
    expect(className).not.toContain('rounded-control')
  })

  it('gives a panel button only the control radius', () => {
    const className = classOf('panel')

    expect(className).toContain('rounded-control')
    expect(className).not.toContain('rounded-action')
  })
})
