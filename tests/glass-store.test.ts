// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  DEFAULT_GLASS_LEVEL,
  GLASS_FALLBACK_REASON,
  selectGlassLevel,
  useGlassStore,
} from '@/lib/glass-store'
import { STORAGE_KEYS } from '@/lib/storage-keys'

beforeEach(() => {
  window.localStorage.clear()
  document.documentElement.dataset.os = 'other'
  useGlassStore.setState({ level: DEFAULT_GLASS_LEVEL, isFallback: false })
})

describe('glass fallback state', () => {
  it('reports the slow-frame reason', () => {
    expect(GLASS_FALLBACK_REASON).toBe('Reduced because of slow frames')
  })

  it('uses Light while the fallback is set', () => {
    useGlassStore.getState().applyFallback()

    expect(selectGlassLevel(useGlassStore.getState())).toBe('light')
  })

  it('never persists the fallback, so the next start retries Full', async () => {
    useGlassStore.getState().setLevel('full')
    useGlassStore.getState().applyFallback()

    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.glassLevel) ?? '{}')

    expect(stored.state).toEqual({ level: 'full' })

    vi.resetModules()
    const fresh = await import('@/lib/glass-store')

    expect(fresh.useGlassStore.getState().isFallback).toBe(false)
    expect(fresh.selectGlassLevel(fresh.useGlassStore.getState())).toBe('full')
  })

  it('clears the fallback when the user picks Full again', () => {
    useGlassStore.getState().applyFallback()
    useGlassStore.getState().setLevel('full')

    expect(useGlassStore.getState().isFallback).toBe(false)
  })
})
