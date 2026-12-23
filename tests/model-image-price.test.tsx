// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ModelImagePrice } from '@/features/generator/model/ModelImagePrice'

import type { CatalogEntry } from '../src/core/catalog'

const MISSING_ENTRY: CatalogEntry = {
  modelId: 'bytedance-seed/seedream-5-0-flash',
  presetId: 'seedream-5-0-flash',
  provider: null,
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

afterEach(cleanup)

describe('ModelImagePrice', () => {
  it('says Price unknown for a missing model instead of a number', () => {
    render(
      <ModelImagePrice id="seedream-5-0-flash" entry={MISSING_ENTRY} fallbackText="from $0.018" />,
    )

    expect(screen.getByText('Price unknown')).toBeTruthy()
    expect(screen.queryByText(/\$/)).toBeNull()
  })

  it('takes the row accent from the quote instead of the catalog discount', () => {
    const entry: CatalogEntry = {
      ...MISSING_ENTRY,
      modelId: 'bytedance-seed/seedream-5-0-flash',
      provider: 'openrouter',
      status: 'available',
      pricing: {
        skus: { output_image_base_image: 0.018, input_image_base_image: 0 },
        listSkus: { output_image_base_image: 0.018, input_image_base_image: 0 },
        discount: 0.4,
        source: 'live',
        fetchedAt: '',
      },
    }

    render(<ModelImagePrice id="seedream-5-0-flash" entry={entry} fallbackText="from $0.018" />)

    expect(screen.getByText('$0.018+').className).toContain('text-fg-2')
  })

  it('marks a discounted quote row with the accent color', () => {
    const entry: CatalogEntry = {
      ...MISSING_ENTRY,
      modelId: 'bytedance-seed/seedream-5-0-flash',
      provider: 'openrouter',
      status: 'available',
      pricing: {
        skus: { output_image_base_image: 0.018, input_image_base_image: 0 },
        listSkus: { output_image_base_image: 0.036, input_image_base_image: 0 },
        discount: 0,
        source: 'live',
        fetchedAt: '',
      },
    }

    render(<ModelImagePrice id="seedream-5-0-flash" entry={entry} fallbackText="from $0.018" />)

    expect(screen.getByText('$0.018+').className).toContain('text-accent')
  })
})
