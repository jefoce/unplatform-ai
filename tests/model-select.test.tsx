// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { ModelSelect } from '@/features/tools/model-select'

const FAST: ToolAvailabilityEntry = {
  role: 'upscale',
  engine: 'builtin',
  endpointId: null,
  modelId: 'realesr-x4v3',
  title: 'realesr-x4v3',
  kind: 'image',
  maskMax: 0,
  priceUsd: null,
  tier: 'fast',
  installed: true,
  outdated: false,
  minFreeMemoryMb: 2048,
  sizeBytes: 4_535_150,
  toolOptions: [],
  restore: null,
  fps: null,
}

const ANIME: ToolAvailabilityEntry = {
  ...FAST,
  modelId: 'realesr-anime6b',
  title: 'realesr-anime6b',
  tier: 'anime',
  installed: false,
  outdated: false,
  sizeBytes: 16_624_110,
  toolOptions: [],
  restore: null,
  fps: null,
}

const BALANCED: ToolAvailabilityEntry = {
  ...FAST,
  modelId: 'isnet-general-use',
  title: 'isnet-general-use',
  role: 'remove_background',
  tier: 'balanced',
  minFreeMemoryMb: 4096,
  sizeBytes: 164_015_130,
  toolOptions: [],
  restore: null,
  fps: null,
}

const CUSTOM: ToolAvailabilityEntry = {
  role: 'upscale',
  engine: 'custom',
  endpointId: 'endpoint-one',
  modelId: 'custom-upscale',
  title: 'Custom upscaler',
  kind: 'image',
  maskMax: 0,
  priceUsd: null,
  tier: null,
  installed: true,
  outdated: false,
  minFreeMemoryMb: null,
  sizeBytes: null,
  toolOptions: [],
  restore: null,
  fps: null,
}

interface HarnessProps {
  sources: ToolAvailabilityEntry[]
  isLoading?: boolean
  onDownload: (modelId: string) => void
  defaultModelId?: string | null
}

function Harness(props: HarnessProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null)

  return (
    <ModelSelect
      label="Upscale model"
      sources={props.sources}
      selectedKey={selectedKey}
      defaultModelId={props.defaultModelId ?? 'realesr-x4v3'}
      emptyText="No upscaler is available."
      isLoading={props.isLoading}
      onSelect={setSelectedKey}
      onDownload={props.onDownload}
    />
  )
}

function openSelect() {
  fireEvent.click(screen.getByRole('button', { name: 'Upscale model' }))
}

afterEach(() => {
  cleanup()
})

describe('ModelSelect', () => {
  it('defaults to the fast tier and lists tiers plus ComfyUI', () => {
    render(<Harness sources={[ANIME, FAST, CUSTOM]} onDownload={vi.fn()} />)

    expect(screen.getByText('Fast')).toBeTruthy()

    openSelect()

    expect(screen.getByText('Built in')).toBeTruthy()
    expect(screen.getByText('ComfyUI')).toBeTruthy()
    expect(screen.getByRole('radio', { name: /Anime/ })).toBeTruthy()
    expect(screen.getByRole('radio', { name: /Custom upscaler/ })).toBeTruthy()
  })

  it('shows Download inline and opens the dialog for that model id', () => {
    const onDownload = vi.fn<(modelId: string) => void>()

    render(<Harness sources={[ANIME, FAST]} onDownload={onDownload} />)
    openSelect()

    const download = screen.getAllByRole('button', { name: 'Download' })[0]

    if (download === undefined) {
      throw new Error('Download button is missing')
    }

    fireEvent.click(download)

    expect(onDownload).toHaveBeenCalledWith('realesr-anime6b')
    expect(screen.getByText('Anime')).toBeTruthy()
  })

  it('leaves model sizes to the download dialog', () => {
    render(<Harness sources={[BALANCED]} defaultModelId="isnet-general-use" onDownload={vi.fn()} />)

    openSelect()

    expect(screen.queryByText(/\d+(\.\d+)? (MB|GB)/)).toBeNull()
  })

  it('shows a loading row while the sources load', () => {
    render(<Harness sources={[]} isLoading onDownload={vi.fn()} />)

    expect(screen.getByText('Loading models')).toBeTruthy()
    expect(screen.queryByText('No upscaler is available.')).toBeNull()
  })

  it('keeps the empty note when no source is available', () => {
    render(<Harness sources={[]} onDownload={vi.fn()} />)

    expect(screen.getByText('No upscaler is available.')).toBeTruthy()
  })
})
