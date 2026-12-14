// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MaskAreaBrush } from '@/features/tools/mask/mask-area-brush'
import { MaskAreaControls } from '@/features/tools/mask/mask-area-controls'
import type { MaskAreaActions, MaskAreaItem } from '@/features/tools/mask/mask-area-model'
import { MaskAreaRectView } from '@/features/tools/mask/mask-area-rect'

afterEach(() => {
  cleanup()
})

function area(prompt: string): MaskAreaItem {
  return {
    id: 'area-one',
    shape: 'rect',
    rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
    refId: null,
    refVersionId: null,
    prompt,
    mask: null,
  }
}

function actions(): MaskAreaActions {
  return {
    versions: [],
    onSetShape: vi.fn(),
    onSetVersion: vi.fn(),
    onSetPrompt: vi.fn(),
    onDelete: vi.fn(),
  }
}

describe('mask area controls', () => {
  it('keeps the number as the move handle and exposes both controls', () => {
    render(
      <MaskAreaControls
        area={area('')}
        number={1}
        isSelected={false}
        promptMaxChars={200}
        onSetPrompt={vi.fn()}
        onOpenOptions={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('Move area 1')).toBeTruthy()
    expect(screen.getByLabelText('Edit text for area 1')).toBeTruthy()

    const textButton = screen.getByLabelText('Edit text for area 1')

    expect(textButton.getAttribute('data-mask-area-text')).toBe('add')
    expect(textButton.className).toContain('size-5')
    expect(screen.getByLabelText('Move area 1').className).toContain('size-5')
    expect(textButton.closest('.glass-control')).toBeTruthy()
  })

  it('prefills the field and writes every keystroke to the draft', async () => {
    const onSetPrompt = vi.fn()

    render(
      <MaskAreaControls
        area={area('make it blue')}
        number={1}
        isSelected={false}
        promptMaxChars={200}
        onSetPrompt={onSetPrompt}
        onOpenOptions={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('Edit text for area 1').getAttribute('data-mask-area-text')).toBe(
      'filled',
    )

    fireEvent.click(screen.getByLabelText('Edit text for area 1'))

    const field = await screen.findByLabelText<HTMLTextAreaElement>('Text for area 1')

    expect(field.value).toBe('make it blue')
    expect(screen.getByText('12/200')).toBeTruthy()

    fireEvent.change(field, { target: { value: 'make it red' } })

    expect(onSetPrompt).toHaveBeenCalledWith('area-one', 'make it red')
  })

  it('closes the text field on Cmd and Ctrl Enter', async () => {
    render(
      <MaskAreaControls
        area={area('make it blue')}
        number={1}
        isSelected={false}
        promptMaxChars={null}
        onSetPrompt={vi.fn()}
        onOpenOptions={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByLabelText('Edit text for area 1'))

    const field = await screen.findByLabelText('Text for area 1')

    fireEvent.keyDown(field, { key: 'Enter', metaKey: true })

    await waitFor(() => {
      expect(screen.queryByLabelText('Text for area 1')).toBeNull()
    })
  })
})

describe('mask area rect controls', () => {
  it('anchors the number group at the mask bounds top-left', () => {
    render(
      <MaskAreaRectView
        area={area('')}
        bounds={{ x: 0.2, y: 0.25, w: 0.1, h: 0.1 }}
        number={1}
        src={null}
        refLabel={null}
        isSelected={false}
        size={{ width: 1024, height: 1024 }}
        promptMaxChars={null}
        actions={actions()}
        onSelect={vi.fn()}
        onUpdateRect={vi.fn()}
        onOutline={vi.fn()}
      />,
    )

    const surface = screen.getByLabelText('Move area 1').closest('.glass-control')
    const anchor = surface?.parentElement

    expect(surface).toBeTruthy()
    expect(anchor?.style.left).toBe(`${String(((0.2 - 0.1) / 0.2) * 100)}%`)
    expect(anchor?.style.top).toBe(`${String(((0.25 - 0.1) / 0.2) * 100)}%`)
    expect(anchor?.style.transform).toBe('translate(-100%, -100%)')
    expect(anchor?.style.paddingRight).toBe('8px')
    expect(anchor?.style.paddingBottom).toBe('8px')
  })

  it('anchors a brush pill at the painted bounds top-left', () => {
    render(
      <MaskAreaBrush
        area={{ ...area(''), shape: 'brush', rect: null }}
        bounds={{ x: 0.2, y: 0.25, w: 0.1, h: 0.1 }}
        number={1}
        src={null}
        label={null}
        isSelected={false}
        size={{ width: 1024, height: 1024 }}
        promptMaxChars={null}
        actions={actions()}
        onSelect={vi.fn()}
        onMoveArea={vi.fn()}
        onOutline={vi.fn()}
      />,
    )

    const badge = document.querySelector<HTMLElement>('[data-mask-area-brush]')

    expect(badge?.style.left).toBe('20%')
    expect(badge?.style.top).toBe('25%')
    expect(badge?.style.transform).toBe('translate(-100%, -100%)')
    expect(badge?.style.paddingRight).toBe('8px')
  })
})
