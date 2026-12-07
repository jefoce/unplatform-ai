// @vitest-environment jsdom
import type { KeyboardEvent } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { handleToolPanelKey } from '@/features/tools/tool-panel-keys'

interface FakeKeyParams {
  key: string
  target?: HTMLElement
  defaultPrevented?: boolean
}

function fakeKey(params: FakeKeyParams): KeyboardEvent<HTMLElement> {
  const { key, target = document.createElement('div'), defaultPrevented = false } = params

  return {
    key,
    target,
    defaultPrevented,
    preventDefault: vi.fn(),
  } as unknown as KeyboardEvent<HTMLElement>
}

describe('handleToolPanelKey', () => {
  it('closes the panel on Escape', () => {
    const onClose = vi.fn()
    const onPrimary = vi.fn()

    handleToolPanelKey({ event: fakeKey({ key: 'Escape' }), onClose, onPrimary })

    expect(onClose).toHaveBeenCalledOnce()
    expect(onPrimary).not.toHaveBeenCalled()
  })

  it('runs the primary action on Enter outside a control', () => {
    const onClose = vi.fn()
    const onPrimary = vi.fn()

    handleToolPanelKey({ event: fakeKey({ key: 'Enter' }), onClose, onPrimary })

    expect(onPrimary).toHaveBeenCalledOnce()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('leaves Enter alone inside a control', () => {
    const onPrimary = vi.fn()
    const target = document.createElement('button')

    handleToolPanelKey({
      event: fakeKey({ key: 'Enter', target }),
      onClose: vi.fn(),
      onPrimary,
    })

    expect(onPrimary).not.toHaveBeenCalled()
  })
})
