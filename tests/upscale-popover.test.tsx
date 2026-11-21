// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { isNil } from 'lodash-es'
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
  modelId: 'realesr-x4v3',
  title: 'realesr-x4v3',
  kind: 'image',
  maskMax: 0,
  tier: 'fast',
  installed: true,
  minFreeMemoryMb: 2048,
  sizeBytes: 4_866_417,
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
  tier: null,
  installed: true,
  minFreeMemoryMb: null,
  sizeBytes: null,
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
      onDownload={vi.fn()}
    />
  )
}

function runButton(): HTMLButtonElement {
  const button = document.querySelector<HTMLButtonElement>('[data-upscale-run]')

  if (isNil(button)) {
    throw new Error('Upscale run button is missing')
  }

  return button
}

afterEach(() => {
  cleanup()
})

describe('UpscalePopover', () => {
  it('shows the built-in source and the scaled result size', () => {
    render(<Harness sources={[BUILTIN]} onRun={vi.fn()} />)

    expect(screen.getByText('Fast')).toBeTruthy()
    expect(screen.getByText('Result 2048 × 2048')).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: /^4x/ }))

    expect(screen.getByText('Result 4096 × 4096')).toBeTruthy()
  })

  it('lists a custom source without a target picker and disables the run', () => {
    render(<Harness sources={[BUILTIN, CUSTOM]} onRun={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Upscale model' }))
    fireEvent.click(screen.getByRole('radio', { name: /Custom upscaler/ }))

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
