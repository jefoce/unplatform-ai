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
  useGlassStore.setState({ level: DEFAULT_GLASS_LEVEL, previewLevel: null, isFallback: false })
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

describe('glass preview', () => {
  it('shows the preview without persisting it', () => {
    useGlassStore.getState().setLevel('off')
    useGlassStore.getState().setPreviewLevel('light')

    expect(useGlassStore.getState().level).toBe('off')
    expect(selectGlassLevel(useGlassStore.getState())).toBe('light')

    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.glassLevel) ?? '{}')

    expect(stored.state).toEqual({ level: 'off' })
  })

  it('leaves the saved value untouched when clearing the preview', () => {
    useGlassStore.getState().setLevel('off')
    useGlassStore.getState().setPreviewLevel('light')
    useGlassStore.getState().setPreviewLevel(null)

    expect(useGlassStore.getState().level).toBe('off')

    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.glassLevel) ?? '{}')

    expect(stored.state).toEqual({ level: 'off' })
  })

  it('clears the preview when rehydrated', async () => {
    useGlassStore.getState().setLevel('off')
    vi.resetModules()
    const fresh = await import('@/lib/glass-store')

    fresh.useGlassStore.setState({ previewLevel: 'light' })
    await fresh.useGlassStore.persist.rehydrate()

    expect(fresh.useGlassStore.getState().previewLevel).toBeNull()
    expect(fresh.useGlassStore.getState().level).toBe('off')
  })
})
