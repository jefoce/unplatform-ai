// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { type UpscaleRunChoice } from '@/features/tools/upscale-panel'
import { UpscalePopover } from '@/features/tools/upscale-popover'

import { imageItem } from './helpers/image-details-fixture'

const BUILTIN: ToolAvailabilityEntry = {
  role: 'upscale',
  engine: 'builtin',
  provider: null,
  endpointId: null,
  modelId: 'realesr-general-x4v3',
  title: 'Real-ESRGAN x4 (general)',
  kind: 'image',
  maskMax: 0,
}

const CUSTOM: ToolAvailabilityEntry = {
  role: 'upscale',
  engine: 'custom',
  provider: 'custom',
  endpointId: 'endpoint-one',
  modelId: 'custom-upscale',
  title: 'Custom upscaler',
  kind: 'image',
  maskMax: 0,
}

interface HarnessProps {
  sources: ToolAvailabilityEntry[]
  isRunning?: boolean
  priceUsd?: number | null
  onRun: (choice: UpscaleRunChoice) => void
}

function Harness(props: HarnessProps) {
  const [isOpen, setIsOpen] = useState(true)

  return (
    <UpscalePopover
      item={imageItem()}
      sources={props.sources}
      isOpen={isOpen}
      isRunning={props.isRunning ?? false}
      progress={null}
      priceUsd={props.priceUsd}
      onOpenChange={setIsOpen}
      onRun={props.onRun}
    />
  )
}

function runButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: /Upscale/ })
}

afterEach(() => {
  cleanup()
})

describe('UpscalePopover', () => {
  it('shows the built-in source and the scaled result size', () => {
    render(<Harness sources={[BUILTIN]} onRun={vi.fn()} />)

    expect(screen.getByText('Built in')).toBeTruthy()
    expect(screen.getByText('Real-ESRGAN x4 (general)')).toBeTruthy()
    expect(screen.getByText('Result 2048 × 2048')).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: /^4x/ }))

    expect(screen.getByText('Result 4096 × 4096')).toBeTruthy()
  })

  it('lists a custom source without a target picker and disables the run', () => {
    render(<Harness sources={[BUILTIN, CUSTOM]} onRun={vi.fn()} />)

    fireEvent.click(screen.getByRole('radio', { name: /Custom/ }))

    expect(screen.getByText('Custom upscaler')).toBeTruthy()
    expect(screen.queryByRole('radiogroup', { name: 'Upscale target' })).toBeNull()
    expect(runButton().disabled).toBe(true)
  })

  it('disables the run while a job is active', () => {
    render(<Harness sources={[BUILTIN]} isRunning onRun={vi.fn()} />)

    expect(runButton().disabled).toBe(true)
  })

  it('disables the run when no source is available', () => {
    render(<Harness sources={[]} onRun={vi.fn()} />)

    expect(screen.getByText('No upscaler is available.')).toBeTruthy()
    expect(runButton().disabled).toBe(true)
  })

  it('has no price line when the source is free', () => {
    render(<Harness sources={[BUILTIN]} onRun={vi.fn()} />)

    expect(screen.queryByText('Price')).toBeNull()
  })

  it('shows a price line for a paid source', () => {
    render(<Harness sources={[BUILTIN]} priceUsd={0.05} onRun={vi.fn()} />)

    expect(screen.getByText('Price')).toBeTruthy()
    expect(screen.getByText('$0.05')).toBeTruthy()
  })

  it('runs on Enter and closes on Escape', () => {
    const onRun = vi.fn<(choice: UpscaleRunChoice) => void>()

    render(<Harness sources={[BUILTIN]} onRun={onRun} />)

    const dialog = screen.getByRole('dialog', { name: 'Upscale' })

    fireEvent.keyDown(dialog, { key: 'Enter' })

    expect(onRun).toHaveBeenCalledWith({ source: BUILTIN, scale: 2 })
    expect(screen.queryByRole('dialog', { name: 'Upscale' })).toBeNull()

    fireEvent.click(screen.getByLabelText('Tools'))
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Upscale' }), { key: 'Escape' })

    expect(screen.queryByRole('dialog', { name: 'Upscale' })).toBeNull()
  })
})
