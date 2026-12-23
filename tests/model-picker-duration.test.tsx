// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ModelPicker } from '@/features/generator/model/ModelPicker'
import { useGeneratorStore } from '@/features/generator/store/store'
import { useCatalog } from '@/lib/api/catalog'
import { Price } from '@/ui/Price'

import type { CatalogEntry } from '../src/core/catalog'
import { formatRate } from '../src/core/pricing/format'
import type { PricingInfo } from '../src/core/pricing/types'
import { required } from './helpers/required'

vi.mock('@/lib/api/catalog', () => {
  return {
    useCatalog: vi.fn(() => {
      return { catalog: undefined, isLoading: false, isValidating: false }
    }),
    refreshCatalog: vi.fn(async () => {}),
  }
})

const mockUseCatalog = vi.mocked(useCatalog)

const PRICING: PricingInfo = {
  skus: {
    duration_seconds_480p: 0.0425,
    duration_seconds_720p: 0.085,
    duration_seconds_1080p: 0.17,
  },
  listSkus: {
    duration_seconds_480p: 0.05,
    duration_seconds_720p: 0.1,
    duration_seconds_1080p: 0.2,
  },
  discount: 0.15,
  source: 'live',
  fetchedAt: '',
}

function entry(pricing: PricingInfo): CatalogEntry {
  return {
    modelId: 'alibaba/wan-3.0',
    presetId: 'wan-3.0',
    provider: 'openrouter',
    status: 'available',
    reason: null,
    pricing,
    source: {
      kind: 'openrouter',
      instanceId: 'openrouter',
      badge: null,
      workflowName: null,
      local: false,
    },
  }
}

function unavailable(status: 'missing' | 'no_provider', reason: string): CatalogEntry {
  return { ...entry(PRICING), status, reason }
}

function useEntries(entries: CatalogEntry[]): void {
  mockUseCatalog.mockReturnValue({
    catalog: {
      entries,
      fetchedAt: '2026-01-01T00:00:00.000Z',
      toolModelPresetIds: [],
      endpointNotices: [],
    },
    isLoading: false,
    isValidating: false,
  })
}

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  mockUseCatalog.mockReturnValue({ catalog: undefined, isLoading: false, isValidating: false })
  useGeneratorStore.setState({ presetId: 'wan-3.0' })
  vi.stubGlobal('ResizeObserver', Observer)

  vi.stubGlobal('matchMedia', () => {
    return {
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }
  })
})

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

describe('ModelPicker duration badge', () => {
  it('shows the billable range instead of the quick-chip options', () => {
    render(<ModelPicker />)
    fireEvent.click(screen.getByRole('button', { name: /Model/ }))
    const dialog = screen.getByRole('dialog')

    const cases = [
      ['Wan 3.0', '5-30s'],
      ['Happy Wan', '5-45s'],
      ['Seedance 2.0', '4-15s'],
      ['Seedance 2.5', '4-30s'],
    ] as const

    for (const [title, badge] of cases) {
      const row = required(within(dialog).getByText(title).closest('button'), title)

      expect(within(row).getByText(badge), title).toBeTruthy()
    }
  })
})

describe('ModelPicker rows', () => {
  it('shows only the final rate, with no struck list, chip or description', () => {
    useEntries([entry(PRICING)])
    render(<ModelPicker />)
    fireEvent.click(screen.getByRole('button', { name: /Model/ }))
    const dialog = screen.getByRole('dialog')
    const row = within(dialog).getByText('Wan 3.0').closest('button') as HTMLElement

    // One price per row: the final rate only, no struck list and no % off chip.
    expect(within(row).queryByText('$0.05/s+')).toBeNull()
    expect(within(row).queryByText(/% off/)).toBeNull()
    expect(within(row).getByText('$0.043/s+').className).toContain('text-accent')
    expect(within(dialog).queryByText('Blocks realistic faces in references')).toBeNull()
  })
})

describe('ModelPicker unavailable rows', () => {
  it('disables a missing row with the reason and no price', () => {
    useEntries([unavailable('missing', 'Not available on OpenRouter right now.')])

    render(<ModelPicker />)
    fireEvent.click(screen.getByRole('button', { name: /Model/ }))
    const dialog = screen.getByRole('dialog')
    const row = within(dialog).getByText('Wan 3.0').closest('button') as HTMLButtonElement

    expect(row.disabled).toBe(true)
    expect(within(row).getByText('Not available on OpenRouter right now.')).toBeTruthy()
    expect(within(row).queryByText('$0.05/s+')).toBeNull()
    expect(within(row).queryByText('$0.043/s+')).toBeNull()
  })

  it('keeps the selection and the picker open when a disabled row is clicked', () => {
    const missing = unavailable('missing', 'Not available on OpenRouter right now.')

    useEntries([
      missing,
      { ...missing, modelId: 'bytedance/seedance-2.0', presetId: 'seedance-2.0' },
    ])

    render(<ModelPicker />)
    fireEvent.click(screen.getByRole('button', { name: /Model/ }))
    const dialog = screen.getByRole('dialog')
    const row = within(dialog).getByText('Seedance 2.0').closest('button') as HTMLElement

    fireEvent.click(row)

    expect(useGeneratorStore.getState().presetId).toBe('wan-3.0')
    expect(screen.getByRole('dialog')).toBe(dialog)
  })

  it('selects an unverified row normally', () => {
    useEntries([{ ...entry(PRICING), status: 'unverified' }])

    render(<ModelPicker />)
    fireEvent.click(screen.getByRole('button', { name: /Model/ }))
    const dialog = screen.getByRole('dialog')
    const row = within(dialog).getByText('Seedance 2.0').closest('button') as HTMLButtonElement

    expect(row.disabled).toBe(false)
    fireEvent.click(row)
    expect(useGeneratorStore.getState().presetId).toBe('seedance-2.0')
  })
})

describe('Model card', () => {
  it('keeps the percent off and drops the struck list rate', () => {
    useEntries([entry(PRICING)])
    render(<ModelPicker quote={{ usd: 0.0425, listUsd: 0.05 }} />)
    const trigger = screen.getByRole('button', { name: /Model/ })

    // The struck list rate lives on Generate only.
    expect(trigger.querySelector('.line-through')).toBeNull()
    expect(within(trigger).getByText('15% off').className).toContain('text-accent')
  })

  it('derives the chip from the quote, not the catalog discount', () => {
    useEntries([entry({ ...PRICING, discount: 0.4 })])
    render(<ModelPicker quote={{ usd: 0.05, listUsd: 0.05 }} />)
    const trigger = screen.getByRole('button', { name: /Model/ })

    expect(within(trigger).queryByText(/% off/)).toBeNull()
  })

  it('keeps tool rows without a discount', () => {
    useEntries([entry(PRICING)])

    render(
      <ModelPicker
        activeTool="mask"
        kind="image"
        models={[{ id: 'mask', title: 'Mask', icon: 'sparkles', description: '', priceText: '' }]}
        quote={{ usd: 0.5, listUsd: 1 }}
      />,
    )

    const trigger = screen.getByRole('button', { name: /Tool/ })

    expect(within(trigger).queryByText(/% off/)).toBeNull()
  })
})

describe('Price', () => {
  it('shows the struck list price and effective price without a label by default', () => {
    render(<Price current={0.0425} list={0.05} discount={0.15} format={formatRate} />)

    expect(screen.getByText('$0.05/s').className).toContain('line-through')
    expect(screen.getByText('$0.043/s').className).toContain('text-accent')
    expect(screen.queryByText(/% off/)).toBeNull()
  })

  it('shows the percent off only when asked', () => {
    render(
      <Price current={0.0425} list={0.05} discount={0.15} format={formatRate} showDiscountLabel />,
    )

    expect(screen.getByText('15% off').className).toContain('text-accent')
  })

  it('never wraps', () => {
    const { container } = render(<Price current={0.0425} format={formatRate} />)

    expect(container.firstElementChild?.className).toContain('whitespace-nowrap')
  })

  it('uses the onAccent tone on the accent button', () => {
    render(
      <Price
        current={0.0425}
        list={0.05}
        discount={0.15}
        format={formatRate}
        tone="onAccent"
        showDiscountLabel
      />,
    )

    expect(screen.getByText('$0.05/s').className).toContain('text-on-accent/55')
    expect(screen.getByText('$0.05/s').className).toContain('line-through')
    expect(screen.getByText('$0.043/s').className).toContain('text-on-accent')
    expect(screen.getByText('15% off').className).toContain('text-on-accent/80')
  })

  it('hides the discount when the list amount is below the current amount', () => {
    render(
      <Price current={0.06} list={0.05} discount={0.5} format={formatRate} showDiscountLabel />,
    )

    expect(screen.queryByText(/% off/)).toBeNull()
    expect(screen.queryByText('$0.05/s')).toBeNull()
  })

  it('hides the struck price when list and current match', () => {
    const { container } = render(<Price current={0.05} list={0.05} format={formatRate} />)
    const current = screen.getByText('$0.05/s')

    expect(container.querySelector('.line-through')).toBeNull()
    expect(current.className).toContain('text-fg-2')
    expect(screen.queryByText(/% off/)).toBeNull()
  })
})
