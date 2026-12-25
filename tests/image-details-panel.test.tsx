// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import type { RecordSource } from '@/core/schemas/record-source'
import { DetailsPanel } from '@/features/history/details/DetailsPanel'

import { type HistoryItem } from '../src/lib/feed/history-item'
import { videoItem } from '../src/lib/feed/video-item'
import { record } from './helpers/history'
import { imageItem, savedOutput } from './helpers/image-details-fixture'

interface PanelCase {
  kind: 'video' | 'image'
  title: string
  makeItem: () => HistoryItem
  labels: string[]
  makeUnsupportedItem: () => HistoryItem
  unsupportedLabels: string[]
  hiddenLabels: string[]
  seed: number | null
}

const CASES: PanelCase[] = [
  {
    kind: 'video',
    title: 'Seedance',
    makeItem: () => {
      return videoItem(record('video-details'))
    },
    labels: ['1080p', '4s', '16:9', 'Audio on'],
    makeUnsupportedItem: () => {
      return videoItem(record('video-details'))
    },
    unsupportedLabels: ['1080p'],
    hiddenLabels: [],
    seed: null,
  },
  {
    kind: 'image',
    title: 'GPT Image 2.5 Sunburst',
    makeItem: () => {
      return imageItem({ output: savedOutput(42) })
    },
    labels: ['Extra High', 'Transparent'],
    makeUnsupportedItem: () => {
      return imageItem({
        presetId: 'gemini-3.1-flash-image',
        title: 'Nano Banana 2',
        resolution: '1K',
        quality: 'high',
        background: 'opaque',
      })
    },
    unsupportedLabels: ['1K'],
    hiddenLabels: ['High', 'Opaque', 'Default'],
    seed: 42,
  },
]

afterEach(() => {
  cleanup()
})

describe.each(CASES)('$kind shared details panel', (testCase) => {
  it('keeps the model chip clear of the viewer close button when inset', () => {
    render(<DetailsPanel item={testCase.makeItem()} topRightInset />)

    const header = screen.getByText(testCase.title).parentElement

    expect(header?.className).toContain('pr-10')
  })

  it('uses the preset labels for every supported setting', () => {
    render(<DetailsPanel item={testCase.makeItem()} />)

    for (const label of testCase.labels) {
      expect(screen.getByText(label)).not.toBeNull()
    }
  })

  it('hides settings the preset does not support', () => {
    render(<DetailsPanel item={testCase.makeUnsupportedItem()} />)

    for (const label of testCase.unsupportedLabels) {
      expect(screen.getByText(label)).not.toBeNull()
    }

    for (const label of testCase.hiddenLabels) {
      expect(screen.queryByText(label)).toBeNull()
    }
  })

  it('marks an unreported cost as an estimate', () => {
    if (testCase.kind !== 'image') {
      return
    }

    render(<DetailsPanel item={imageItem({ actualUsd: null })} />)

    expect(screen.getByText('≈ $0.20')).not.toBeNull()
  })

  it('shows the actual cost when it is reported', () => {
    if (testCase.kind !== 'image') {
      return
    }

    render(<DetailsPanel item={imageItem({ actualUsd: 0.2 })} />)

    expect(screen.getByText('$0.20')).not.toBeNull()
    expect(screen.queryByText('≈ $0.20')).toBeNull()
  })

  it('renders the per-kind image actions', () => {
    if (testCase.kind !== 'image') {
      return
    }

    render(<DetailsPanel item={testCase.makeItem()} />)

    expect(screen.getByRole('button', { name: 'Reuse' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Like' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Reference' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'More actions' })).not.toBeNull()
  })

  it('shows the output seed only for saved image outputs and offers no Use seed action', () => {
    render(<DetailsPanel item={testCase.makeItem()} />)

    // Users have no use for the old copy-seed action. The seed chip stays.
    expect(screen.queryByRole('button', { name: 'Use seed' })).toBeNull()

    if (testCase.seed === null) {
      expect(screen.queryByText(/^Seed /)).toBeNull()

      return
    }

    expect(screen.getByText(`Seed ${testCase.seed}`)).not.toBeNull()
  })
})

describe('image settings without a preset', () => {
  it('shows only the resolution and aspect the record carries', () => {
    render(<DetailsPanel item={imageItem({ presetId: 'retired-image-model', resolution: '2K' })} />)

    expect(screen.getByText('2K')).not.toBeNull()
    expect(screen.getByText('1:1')).not.toBeNull()
    expect(screen.queryByText('Extra High')).toBeNull()
    expect(screen.queryByText('Transparent')).toBeNull()
  })
})

describe('local price visibility', () => {
  const LOCAL: RecordSource = {
    kind: 'custom',
    instanceId: 'cu1',
    badge: 'CU1',
    presetTitle: 'Local Image',
    workflowName: null,
    endpointLabel: 'Studio PC',
    local: true,
  }

  it('hides a local zero price', () => {
    render(<DetailsPanel item={imageItem({ actualUsd: 0, source: LOCAL })} />)

    expect(screen.queryByText('$0.00')).toBeNull()
  })

  it('shows a local override', () => {
    render(<DetailsPanel item={imageItem({ actualUsd: 0.5, source: LOCAL })} />)

    expect(screen.getByText('$0.50')).not.toBeNull()
  })
})

describe('mask chip', () => {
  it('shows the mask area count', () => {
    render(
      <DetailsPanel
        item={imageItem({
          maskMode: {
            regions: [
              { index: 1, maskId: 'mask-1', refIds: [] },
              { index: 2, maskId: 'mask-2', refIds: [] },
            ],
            transport: 'native-areas',
          },
        })}
      />,
    )

    // The chip carries the area count added with the mask version reuse work.
    expect(screen.getByText('Mask 2 areas')).not.toBeNull()
    expect(screen.queryByText('Mask')).toBeNull()
  })
})

describe('image references', () => {
  it('renders one thumb for each reference', () => {
    const { container } = render(
      <DetailsPanel item={imageItem({ references: ['reference-one', 'reference-two'] })} />,
    )

    expect(container.querySelectorAll('img[src^="/api/thumbs/uploads/"]')).toHaveLength(2)
  })
})
