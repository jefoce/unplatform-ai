'use client'

import { isNil } from 'lodash-es'

import { toastError } from '@/lib/notify'

import { type FilmEngine, loadFilmParts } from './film-parts'

/** Wait after a failure. Every draw asks for the engine, so without it a failure never ends. */
const RETRY_MS = 30_000

let engine: FilmEngine | null = null
let isLoading = false
let retryAt = 0

/** Who draws again once the engine is there. A set, so many draws ask for one redraw. */
const waiting = new Set<() => void>()

async function load(): Promise<void> {
  isLoading = true

  try {
    engine = await loadFilmParts()
  } catch (error) {
    // Nobody draws again now. The same failure would only come back at once.
    retryAt = Date.now() + RETRY_MS
    waiting.clear()
    toastError(error)

    return
  } finally {
    isLoading = false
  }

  const ready = [...waiting]

  waiting.clear()

  for (const redraw of ready) {
    redraw()
  }
}

/** The engine once it is there. The first call loads it, and `onReady` runs once after that. */
export function filmEngine(onReady: () => void): FilmEngine | null {
  if (!isNil(engine)) {
    return engine
  }

  if (!isLoading && Date.now() < retryAt) {
    return null
  }

  waiting.add(onReady)

  if (!isLoading) {
    void load()
  }

  return null
}
