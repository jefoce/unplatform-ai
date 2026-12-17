// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { ModelOption } from '@/features/tools/model-option'
import { Button } from '@/ui/Button'

const SOURCE: ToolAvailabilityEntry = {
  role: 'upscale',
  engine: 'builtin',
  endpointId: null,
  modelId: 'realesr-x4v3',
  title: 'realesr-x4v3',
  kind: 'image',
  maskMax: 0,
  priceUsd: null,
  tier: 'fast',
  installed: false,
  outdated: false,
  sizeBytes: 3_500_000,
  toolOptions: [],
  restore: null,
  fps: null,
  minFreeMemoryMb: 20,
}

function renderOption(isSelected: boolean) {
  return render(
    <ModelOption source={SOURCE} isSelected={isSelected} onSelect={vi.fn()} onDownload={vi.fn()} />,
  )
}

afterEach(cleanup)

describe('ModelOption', () => {
  it('keeps the selected highlight on the outer row', () => {
    const { container } = renderOption(true)
    const row = container.firstElementChild

    expect(row?.className).toContain('glass-control')
    expect(row?.className).not.toContain('hover:bg-hover')
  })

  it('puts the hover highlight on the outer row when unselected', () => {
    const { container } = renderOption(false)
    const row = container.firstElementChild

    expect(row?.className).toContain('hover:bg-hover')
    expect(row?.className).not.toContain('glass-control')
  })

  it('uses the soft segment look for the download button', () => {
    renderOption(false)

    const download = screen.getByText('Download').className

    expect(download).toContain('h-7')
    expect(download).toContain('rounded-control')
    expect(download).toContain('px-3')
    expect(download).toContain('text-xs')
    expect(download).not.toContain('border')
  })

  it('labels an outdated pack with an Update button', () => {
    render(
      <ModelOption
        source={{ ...SOURCE, outdated: true }}
        isSelected={false}
        onSelect={vi.fn()}
        onDownload={vi.fn()}
      />,
    )

    expect(screen.getByText('Update available')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Update' })).toBeTruthy()
  })

  it('renders the soft button variant', () => {
    render(<Button variant="soft">Soft</Button>)

    const button = screen.getByRole('button').className

    expect(button).toContain('bg-hover')
    expect(button).toContain('text-fg-2')
    expect(button).not.toContain('border')
  })
})
