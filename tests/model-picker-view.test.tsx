// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { imagePickerModel } from '@/features/generator/model/image-picker-model'
import { ModelPicker } from '@/features/generator/model/ModelPicker'
import { ModelPickerTrigger } from '@/features/generator/model/ModelPickerTrigger'
import { ModelRow } from '@/features/generator/model/ModelRow'
import { ModelVideoRow } from '@/features/generator/model/ModelVideoRow'
import { contentWidth, fallbackTitle } from '@/features/generator/model/picker-view'
import type { PickerRow } from '@/features/generator/model/picker-groups'
import { videoPickerModel } from '@/features/generator/model/video-picker-model'
import { Popover } from '@/ui/Popover'

import type { CatalogEntry } from '../src/core/catalog'
import type { PickerModel } from '../src/core/feed/picker-model'
import { getPreset } from '../src/core/presets'
import { IMAGE_PRESETS } from '../src/core/presets/image'
import type { PricingInfo } from '../src/core/pricing/types'

vi.mock('@/lib/api/catalog', () => {
  return {
    useCatalog: () => {
      return { catalog: undefined, isLoading: false, isValidating: false }
    },
    refreshCatalog: vi.fn(async () => {}),
  }
})

const WAN = getPreset('wan-3.0')

const PRICING: PricingInfo = {
  skus: { duration_seconds_480p: 0.05 },
  listSkus: { duration_seconds_480p: 0.06 },
  discount: 0,
  source: 'live',
  fetchedAt: '',
}

const IMAGE_ROW: PickerModel = {
  id: 'image-model',
  title: 'Image Model',
  icon: 'sparkles',
  description: 'A description',
  priceText: 'from $0.01',
}

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function handleNoop(): void {}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)

  vi.stubGlobal('matchMedia', () => {
    return { matches: false, addEventListener: handleNoop, removeEventListener: handleNoop }
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('videoPickerModel', () => {
  it('builds the row view from the preset and the live entry', () => {
    const entry: CatalogEntry = {
      modelId: 'alibaba/wan-3.0',
      presetId: 'wan-3.0',
      provider: 'openrouter',
      status: 'available',
      reason: null,
      pricing: PRICING,
      source: {
        kind: 'openrouter',
        instanceId: 'openrouter',
        badge: null,
        workflowName: null,
        local: false,
      },
    }

    const model = videoPickerModel(WAN, entry)

    expect(model.id).toBe(WAN.id)
    expect(model.title).toBe(WAN.title)
    expect(model.icon).toBe(WAN.icon)
    expect(model.description).toContain('5-30s')
    expect(model.priceText).toBe('from $0.05/s')
  })
})

describe('contentWidth', () => {
  // The viewport clamp replaces the old max-width caps that cut long titles.
  it('keeps the floor and leaves the cap to the viewport', () => {
    expect(contentWidth(true)).toContain('min-w-96')
    expect(contentWidth(true)).not.toContain('max-w-md')
    expect(contentWidth(false)).toContain('min-w-80')
    expect(contentWidth(false)).not.toContain('max-w-sm')
  })
})

describe('fallbackTitle', () => {
  it('returns the saved title when nothing else resolves', () => {
    expect(
      fallbackTitle({
        selectedId: 'custom.cu1.minimax',
        entry: null,
        savedTitle: 'MiniMax H3',
      }),
    ).toBe('MiniMax H3')
  })

  it('returns null when no title is saved', () => {
    expect(
      fallbackTitle({ selectedId: 'custom.cu1.minimax', entry: null, savedTitle: null }),
    ).toBeNull()
  })

  it('never returns the raw preset id', () => {
    const selectedId = 'custom.cu1.minimax'
    const title = fallbackTitle({ selectedId, entry: null, savedTitle: null })

    expect(title).not.toBe(selectedId)
    expect(title ?? '').not.toContain('custom.')
  })
})

describe('ModelRow generic view', () => {
  it('renders the description and the price text', () => {
    render(<ModelRow model={IMAGE_ROW} entry={null} selected={false} onSelect={vi.fn()} />)

    expect(screen.getByText('Image Model')).toBeTruthy()
    expect(screen.getByText('A description')).toBeTruthy()
    expect(screen.getByText('from $0.01')).toBeTruthy()
  })

  it('reports the selected state on the row button', () => {
    const { rerender } = render(
      <ModelRow model={IMAGE_ROW} entry={null} selected={false} onSelect={vi.fn()} />,
    )

    expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe('false')

    rerender(<ModelRow model={IMAGE_ROW} entry={null} selected onSelect={vi.fn()} />)

    expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe('true')
  })

  it('clamps a long description to two lines with a title', () => {
    const description =
      'A very long image model description that should wrap across two lines and then clamp with an ellipsis when it keeps growing.'

    render(
      <ModelRow
        model={{ ...IMAGE_ROW, description }}
        entry={null}
        selected={false}
        onSelect={vi.fn()}
      />,
    )

    const node = screen.getByText(description)

    expect(node.className).toContain('line-clamp-2')
    expect(node.className).not.toContain('truncate')
    expect(node.getAttribute('title')).toBe(description)
  })
})

describe('ModelRow image view', () => {
  it('disables a missing image model and shows the reason', () => {
    const preset = IMAGE_PRESETS[0]
    const handleSelect = vi.fn()

    const entry: CatalogEntry = {
      modelId: preset.bindings[0].modelId,
      presetId: preset.id,
      provider: 'openrouter',
      status: 'missing',
      reason: 'Not available on OpenRouter right now.',
      pricing: null,
      source: {
        kind: 'openrouter',
        instanceId: 'openrouter',
        badge: null,
        workflowName: null,
        local: false,
      },
    }

    render(
      <ModelRow
        model={imagePickerModel(preset)}
        entry={entry}
        selected={false}
        onSelect={handleSelect}
      />,
    )

    const row = screen.getByRole('button')

    expect((row as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Not available on OpenRouter right now.')).toBeTruthy()

    fireEvent.click(row)

    expect(handleSelect).not.toHaveBeenCalled()
  })
})

describe('ModelVideoRow', () => {
  const LONG_TITLE = 'Wan 3.0 Ultra Long Title That Would Wrap'

  const LONG_ROW: PickerModel = {
    id: WAN.id,
    title: LONG_TITLE,
    icon: WAN.icon,
    description: '',
    priceText: '',
  }

  const DISCOUNTED_ENTRY: CatalogEntry = {
    modelId: 'alibaba/wan-3.0',
    presetId: 'wan-3.0',
    provider: null,
    status: 'no_provider',
    reason: null,
    pricing: { ...PRICING, listSkus: { duration_seconds_480p: 0.06 }, discount: 0.15 },
    source: {
      kind: 'openrouter',
      instanceId: 'openrouter',
      badge: null,
      workflowName: null,
      local: false,
    },
  }

  it('keeps a long title on one truncated line and still shows the price', () => {
    render(
      <ModelVideoRow
        model={LONG_ROW}
        preset={WAN}
        entry={DISCOUNTED_ENTRY}
        selected={false}
        onSelect={vi.fn()}
      />,
    )

    const title = screen.getByText(LONG_TITLE)

    expect(title.className).toContain('truncate')
    expect(title.className).toContain('whitespace-nowrap')
    expect(title.className).not.toContain('wrap-break-word')
    expect(screen.getByText('$0.05/s')).toBeTruthy()
  })

  // One price per row: the final price carries the accent, no struck list price and no chip.
  it('shows only the accent price, without the list price or the chip', () => {
    render(
      <ModelVideoRow
        model={LONG_ROW}
        preset={WAN}
        entry={DISCOUNTED_ENTRY}
        selected={false}
        onSelect={vi.fn()}
      />,
    )

    const row = screen.getByRole('button', { name: new RegExp(LONG_TITLE) })

    expect(screen.getByText('$0.05/s').className).toContain('text-accent')
    expect(row.textContent).not.toContain('$0.06/s')
    expect(row.textContent).not.toMatch(/15% off/)
  })
})

describe('ModelPicker panel card', () => {
  const WAN_ROW: PickerRow = {
    id: WAN.id,
    title: WAN.title,
    icon: WAN.icon,
    description: '',
    priceText: '',
    resolutionText: null,
    durationText: null,
    hasAudio: true,
    mediaKind: 'video',
  }

  // The card keeps the full detail: the struck list rate and the percent off.
  it('shows the struck list rate next to the discount chip', () => {
    render(
      <Popover>
        <ModelPickerTrigger
          model={WAN_ROW}
          title={WAN.title}
          discount={0.15}
          listRateText="$0.06/s"
          kind="video"
        />
      </Popover>,
    )

    const card = screen.getByRole('button', { name: /Model/ })

    expect(within(card).getByText('$0.06/s').className).toContain('line-through')
    expect(within(card).getByText('15% off').className).toContain('text-accent')
  })
})

describe('ModelPicker bar variant', () => {
  it('shows the full title and a right chevron without truncation', () => {
    render(<ModelPicker variant="bar" models={[IMAGE_ROW]} selectedId="image-model" />)

    const trigger = screen.getByRole('button', { name: 'Image Model' })

    expect(trigger.textContent).toBe('Image Model')

    expect(trigger.querySelector('svg.lucide-chevron-right')?.getAttribute('aria-hidden')).toBe(
      'true',
    )

    expect(trigger.className).toContain('text-sm')
    expect(trigger.className).toContain('font-semibold')
    expect(trigger.className).not.toContain('truncate')
    expect(screen.getByText('Image Model').className).toContain('whitespace-nowrap')
  })
})

describe('ModelPicker custom models', () => {
  it('selects from the supplied PickerModel list', () => {
    const handleSelect = vi.fn()

    render(<ModelPicker models={[IMAGE_ROW]} selectedId="missing" onSelect={handleSelect} />)
    const trigger = screen.getByRole('button', { name: /Model/ })

    expect(trigger.querySelector('svg.lucide-chevron-right')?.getAttribute('aria-hidden')).toBe(
      'true',
    )

    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('button', { name: /Image Model/ }))

    expect(handleSelect).toHaveBeenCalledWith('image-model')
  })
})
