// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ModelVideoPrice } from '@/features/generator/model/ModelVideoPrice'

import type { CatalogEntry } from '../src/core/catalog'
import { getPreset } from '../src/core/presets'

const WAN = getPreset('wan-3.0')

const MISSING_ENTRY: CatalogEntry = {
  modelId: 'alibaba/wan-3.0',
  presetId: 'wan-3.0',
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

function entry(overrides: { listUsd: number; usd: number; discount: number }): CatalogEntry {
  return {
    modelId: 'alibaba/wan-3.0',
    presetId: 'wan-3.0',
    provider: 'openrouter',
    status: 'available',
    reason: null,
    pricing: {
      skus: { duration_seconds_480p: overrides.usd },
      listSkus: { duration_seconds_480p: overrides.listUsd },
      discount: overrides.discount,
      source: 'live',
      fetchedAt: '',
    },
    source: {
      kind: 'openrouter',
      instanceId: 'openrouter',
      badge: null,
      workflowName: null,
      local: false,
    },
  }
}

afterEach(cleanup)

describe('ModelVideoPrice', () => {
  it('says Price unknown for a missing model instead of leaving the slot blank', () => {
    render(<ModelVideoPrice preset={getPreset('wan-3.0')} entry={MISSING_ENTRY} />)

    expect(screen.getByText('Price unknown')).toBeTruthy()
  })

  it('ignores the raw catalog discount when the quote has no savings', () => {
    render(
      <ModelVideoPrice preset={WAN} entry={entry({ usd: 0.05, listUsd: 0.05, discount: 0.4 })} />,
    )

    expect(screen.getByText('$0.05/s+').className).toContain('text-fg-2')
  })

  it('marks a discounted quote with the accent color', () => {
    render(<ModelVideoPrice preset={WAN} entry={entry({ usd: 0.05, listUsd: 0.1, discount: 0 })} />)

    expect(screen.getByText('$0.05/s+').className).toContain('text-accent')
  })
})
