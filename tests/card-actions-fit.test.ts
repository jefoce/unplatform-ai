import { Heart } from 'lucide-react'
import { describe, expect, it } from 'vitest'

import type { CardAction } from '../src/features/history/actions/card-action'
import { CARD_COMPACT_HEIGHT } from '../src/core/constants'
import {
  fitCompactActions,
  isCompactCardHeight,
} from '../src/features/history/actions/card-actions-fit'

const action = (key: string): CardAction => {
  return {
    key,
    label: key,
    icon: Heart,
    onSelect: () => {},
  }
}

const keysOf = (actions: readonly CardAction[]): string[] => {
  return actions.map((entry) => {
    return entry.key
  })
}

describe('fitCompactActions', () => {
  it('keeps a short list that already fits', () => {
    const actions = [action('favorite'), action('download'), action('reference')]

    expect(keysOf(fitCompactActions({ actions, height: 150 }))).toEqual([
      'favorite',
      'download',
      'reference',
    ])
  })

  it('drops download and reference before the rest', () => {
    const actions = [
      action('favorite'),
      action('download'),
      action('reference'),
      action('use'),
      action('regenerate'),
    ]

    expect(keysOf(fitCompactActions({ actions, height: 150 }))).toEqual([
      'favorite',
      'use',
      'regenerate',
    ])
  })

  it('falls back to the favorite when even the short list is too tall', () => {
    const actions = [action('download'), action('favorite'), action('reference')]

    expect(keysOf(fitCompactActions({ actions, height: 40 }))).toEqual(['favorite'])
  })
})

describe('isCompactCardHeight', () => {
  it('makes a card shorter than the compact height compact', () => {
    expect(isCompactCardHeight(CARD_COMPACT_HEIGHT - 1)).toBe(true)
    expect(isCompactCardHeight(120)).toBe(true)
  })

  it('keeps a tall card full size', () => {
    expect(isCompactCardHeight(CARD_COMPACT_HEIGHT)).toBe(false)
    expect(isCompactCardHeight(400)).toBe(false)
  })

  it('keeps an unmeasured card full size', () => {
    expect(isCompactCardHeight(undefined)).toBe(false)
    expect(isCompactCardHeight(0)).toBe(false)
  })
})
