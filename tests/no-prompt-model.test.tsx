// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { NO_PROMPT_PLACEHOLDER, PromptField } from '@/features/generator/prompt/PromptField'
import { MaskAreaControls } from '@/features/tools/mask/mask-area-controls'
import type { MaskAreaItem } from '@/features/tools/mask/mask-area-model'

vi.hoisted(() => {
  if (typeof window !== 'undefined') {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: () => {
        return { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }
      },
    })
  }
})

afterEach(cleanup)

const handleNoop = () => {}

const AREA: MaskAreaItem = {
  id: 'area-1',
  shape: 'rect',
  rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
  refId: null,
  refVersionId: null,
  prompt: '',
  mask: null,
}

describe('no prompt model', () => {
  it('disables the prompt field with the no prompt placeholder', () => {
    render(<PromptField value="" onChange={handleNoop} onSubmit={handleNoop} isDisabled />)

    const field = screen.getByLabelText('Prompt')

    expect(field.getAttribute('aria-disabled')).toBe('true')
    expect(field.textContent).toBe(NO_PROMPT_PLACEHOLDER)
  })

  it('hides the per area text control', () => {
    const { container } = render(
      <MaskAreaControls
        area={AREA}
        number={1}
        isSelected={false}
        promptMaxChars={0}
        onSetPrompt={handleNoop}
        onOpenOptions={handleNoop}
      />,
    )

    expect(container.querySelector('[data-mask-area-text]')).toBeNull()
  })

  it('keeps the per area text control for a model with a prompt', () => {
    const { container } = render(
      <MaskAreaControls
        area={AREA}
        number={1}
        isSelected={false}
        promptMaxChars={500}
        onSetPrompt={handleNoop}
        onOpenOptions={handleNoop}
      />,
    )

    expect(container.querySelector('[data-mask-area-text]')).not.toBeNull()
  })
})
