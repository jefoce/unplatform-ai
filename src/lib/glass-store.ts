'use client'

import { isNil } from 'lodash-es'
import { z } from 'zod'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { GLASS_LEVELS, type GlassLevel, levelsForOs } from '@/core/glass'
import { moveLocal } from '@/lib/local-store'
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '@/lib/storage-keys'

export const DEFAULT_GLASS_LEVEL: GlassLevel = 'full'

/**
 * Shown in Settings while a session fallback is active.
 */
export const GLASS_FALLBACK_REASON = 'Reduced because of slow frames'

/**
 * Level used when Full is not allowed
 * or the probe reports slow frames.
 */
const SAFE_GLASS_LEVEL: GlassLevel = 'light'

const STORAGE_KEY = STORAGE_KEYS.glassLevel

interface PersistedGlass {
  level: GlassLevel
}

const PersistedGlassSchema = z.object({
  level: z.enum(GLASS_LEVELS).optional(),
})

let didClampStoredLevel = false
let isPreviewSet = false

const glassStorage = createJSONStorage<PersistedGlass>(() => {
  if (typeof window === 'undefined') {
    throw new Error('Glass storage is client only')
  }

  return {
    getItem: (name) => {
      return window.localStorage.getItem(name)
    },
    setItem: (name, value) => {
      if (isPreviewSet) {
        return
      }

      window.localStorage.setItem(name, value)
    },
    removeItem: (name) => {
      window.localStorage.removeItem(name)
    },
  }
})

interface GlassState {
  level: GlassLevel
  previewLevel: GlassLevel | null
  isFallback: boolean
  setLevel: (level: GlassLevel) => void
  setPreviewLevel: (level: GlassLevel | null) => void
  applyFallback: () => void
}

function isLinux(): boolean {
  if (typeof document === 'undefined') {
    return false
  }

  return document.documentElement.dataset.os === 'linux'
}

function allowedLevel(level: GlassLevel): GlassLevel {
  if (levelsForOs(isLinux()).includes(level)) {
    return level
  }

  return SAFE_GLASS_LEVEL
}

function rehydrateGlass(state: GlassState | undefined): void {
  if (!didClampStoredLevel || isNil(state)) {
    return
  }

  didClampStoredLevel = false
  state.setLevel(state.level)
}

function onRehydrate(): (state?: GlassState) => void {
  return rehydrateGlass
}

/**
 * The level in effect, with a session probe fallback overriding a stored Full.
 */
export function selectGlassLevel(state: GlassState): GlassLevel {
  const level = state.previewLevel ?? state.level

  if (state.isFallback && level === 'full') {
    return SAFE_GLASS_LEVEL
  }

  return level
}

// Move the value from the old key before persist reads the shared key.
moveLocal(LEGACY_STORAGE_KEYS.glassLevel, STORAGE_KEY)

export const useGlassStore = create<GlassState>()(
  persist(
    (set) => {
      return {
        level: allowedLevel(DEFAULT_GLASS_LEVEL),
        previewLevel: null,
        isFallback: false,
        setLevel: (level) => {
          set({ level: allowedLevel(level), previewLevel: null, isFallback: false })
        },
        setPreviewLevel: (level) => {
          isPreviewSet = true

          try {
            if (isNil(level)) {
              set({ previewLevel: null })

              return
            }

            set({ previewLevel: allowedLevel(level) })
          } finally {
            isPreviewSet = false
          }
        },
        applyFallback: () => {
          set((state) => {
            if (state.level === 'full') {
              return { isFallback: true }
            }

            return {}
          })
        },
      }
    },
    {
      name: STORAGE_KEY,
      storage: glassStorage,
      partialize: (state) => {
        return { level: state.level }
      },
      merge: (persisted, current) => {
        const parsed = PersistedGlassSchema.safeParse(persisted)

        if (!parsed.success || isNil(parsed.data.level)) {
          didClampStoredLevel = false

          return { ...current, previewLevel: null }
        }

        const level = allowedLevel(parsed.data.level)

        didClampStoredLevel = level !== parsed.data.level

        return { ...current, level, previewLevel: null }
      },
      onRehydrateStorage: onRehydrate,
    },
  ),
)
