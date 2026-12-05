// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { FALLBACK_P95_MS, FALLBACK_PROBE_MS } from '@/core/constants'
import { GLASS_LEVELS, levelsForOs } from '@/core/glass'
import { DEFAULT_GLASS_LEVEL, selectGlassLevel, useGlassStore } from '@/lib/glass-store'
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '@/lib/storage-keys'

describe('glass levels', () => {
  it('lists every level from strongest to weakest', () => {
    expect(GLASS_LEVELS).toEqual(['full', 'light', 'off'])
  })

  it('offers every level elsewhere and no Full on Linux', () => {
    expect(levelsForOs(false)).toEqual(['full', 'light', 'off'])
    expect(levelsForOs(true)).toEqual(['light', 'off'])
  })

  it('keeps the fallback bounds', () => {
    expect(FALLBACK_P95_MS).toBe(25)
    expect(FALLBACK_PROBE_MS).toBe(2000)
  })
})

describe('glass store', () => {
  beforeEach(() => {
    window.localStorage.clear()
    document.documentElement.dataset.os = 'other'
    useGlassStore.setState({ level: DEFAULT_GLASS_LEVEL, isFallback: false })
  })

  it('defaults to Full', () => {
    expect(DEFAULT_GLASS_LEVEL).toBe('full')
    expect(useGlassStore.getState().level).toBe('full')
  })

  it('drops Full to Light on Linux', () => {
    document.documentElement.dataset.os = 'linux'

    useGlassStore.getState().setLevel('full')

    expect(useGlassStore.getState().level).toBe('light')
  })

  it('starts at Light on Linux so the clamp never rewrites a stored level', async () => {
    window.localStorage.clear()
    document.documentElement.dataset.os = 'linux'
    vi.resetModules()

    const fresh = await import('@/lib/glass-store')

    expect(fresh.useGlassStore.getState().level).toBe('light')
  })

  it('keeps a stored Off when the Linux clamp runs', async () => {
    const stored = JSON.stringify({ state: { level: 'off' }, version: 0 })

    window.localStorage.clear()
    document.documentElement.dataset.os = 'other'
    vi.resetModules()

    await import('@/lib/glass-store')
    const { useGlassLevel } = await import('@/lib/use-glass-level')

    window.localStorage.setItem(STORAGE_KEYS.glassLevel, stored)
    document.documentElement.dataset.os = 'linux'

    const Probe = () => {
      useGlassLevel()

      return null
    }

    const container = document.createElement('div')

    document.body.append(container)
    const root = createRoot(container)

    await act(async () => {
      root.render(createElement(Probe))
    })

    expect(document.documentElement.dataset.glass).toBe('light')
    expect(window.localStorage.getItem(STORAGE_KEYS.glassLevel)).toBe(stored)

    await act(async () => {
      root.unmount()
    })
    container.remove()
  })

  it('keeps Full elsewhere', () => {
    useGlassStore.getState().setLevel('full')

    expect(useGlassStore.getState().level).toBe('full')
  })

  it('clears the session fallback when the user picks a level', () => {
    useGlassStore.getState().setLevel('full')
    useGlassStore.getState().applyFallback()

    expect(useGlassStore.getState().isFallback).toBe(true)
    expect(selectGlassLevel(useGlassStore.getState())).toBe('light')

    useGlassStore.getState().setLevel('full')

    expect(useGlassStore.getState().isFallback).toBe(false)
  })

  it('moves a stored level from the old key once', async () => {
    const stored = JSON.stringify({ state: { level: 'off' }, version: 0 })

    window.localStorage.clear()
    window.localStorage.setItem(LEGACY_STORAGE_KEYS.glassLevel, stored)
    vi.resetModules()

    const fresh = await import('@/lib/glass-store')

    expect(window.localStorage.getItem(STORAGE_KEYS.glassLevel)).toBe(stored)
    expect(window.localStorage.getItem(LEGACY_STORAGE_KEYS.glassLevel)).toBeNull()
    expect(fresh.useGlassStore.getState().level).toBe('off')
  })
})
