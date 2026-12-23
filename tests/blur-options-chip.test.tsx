// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { BlurOptionsChip } from '@/features/generator/generate/BlurOptionsChip'

class ResizeObserverStub {
  observe(): void {}

  unobserve(): void {}

  disconnect(): void {}
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub)
})

afterEach(() => {
  cleanup()
})

describe('blur options chip', () => {
  it('labels the strength as Blur and shows its value', () => {
    render(
      <BlurOptionsChip
        label="Blur 47 · Focus 51"
        strength={47}
        focus={51}
        strengthRange={{ min: 0, max: 100, step: 1, defaultValue: 50 }}
        focusRange={{ min: 0, max: 100, step: 1, defaultValue: null }}
        isOpen
        onOpenChange={() => {}}
        onStrength={() => {}}
        onFocus={() => {}}
        onAutoFocus={() => {}}
      />,
    )

    expect(screen.getByText('Blur')).toBeTruthy()
    expect(screen.getByText('47')).toBeTruthy()
    expect(screen.getByLabelText('Blur')).toBeTruthy()
  })

  it('uses the engine ranges and focus default', () => {
    render(
      <BlurOptionsChip
        label="Blur 20 · Focus Auto"
        strength={20}
        focus={null}
        strengthRange={{ min: 0, max: 80, step: 2, defaultValue: 20 }}
        focusRange={{ min: 10, max: 80, step: 1, defaultValue: 30 }}
        isOpen
        onOpenChange={() => {}}
        onStrength={() => {}}
        onFocus={() => {}}
        onAutoFocus={() => {}}
      />,
    )

    expect(screen.getByLabelText('Blur').getAttribute('aria-valuemax')).toBe('80')
    expect(screen.getByLabelText('Blur').getAttribute('aria-valuenow')).toBe('20')
    expect(screen.getByLabelText('Focus').getAttribute('aria-valuemax')).toBe('80')
    expect(screen.getByLabelText('Focus').getAttribute('aria-valuenow')).toBe('30')
    expect(screen.queryByRole('button', { name: 'Auto' })).toBeNull()
    expect(screen.getAllByText('Auto')).toHaveLength(1)
  })
})
