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
})
