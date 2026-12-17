// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { CleanUpEnginePicker } from '@/features/tools/clean-up/clean-up-engine-picker'

afterEach(() => {
  cleanup()
})

describe('clean up engine chip', () => {
  it('shows the engine as an icon chip without an Engine label', () => {
    render(
      <CleanUpEnginePicker
        sources={[]}
        selectedKey={null}
        isDisabled={false}
        onSelect={vi.fn()}
        onDownload={vi.fn()}
      />,
    )

    expect(screen.queryByText('Engine')).toBeNull()
    expect(screen.getByLabelText('Clean up engine')).toBeTruthy()
  })
})
