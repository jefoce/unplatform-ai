// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ModelVideoPrice } from '@/features/generator/model/ModelVideoPrice'

import type { CatalogEntry } from '../src/core/catalog'
import { getPreset } from '../src/core/presets'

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

afterEach(cleanup)

describe('ModelVideoPrice', () => {
  it('says Price unknown for a missing model instead of leaving the slot blank', () => {
    render(<ModelVideoPrice preset={getPreset('wan-3.0')} entry={MISSING_ENTRY} />)

    expect(screen.getByText('Price unknown')).toBeTruthy()
  })
})
