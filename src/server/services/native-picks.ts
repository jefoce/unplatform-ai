import 'server-only'

import path from 'node:path'

import { EXPORT_TOKEN_TTL_MS } from '@/core/constants'

import { globalState } from '../global-state'

type NativePicks = Map<string, number>

const picks = globalState<NativePicks>('nativePicks', () => {
  return new Map()
})

function keyOf(target: string): string {
  return path.resolve(target)
}

/**
 * Remembers a path the native file dialog returned.
 */
export function rememberNativePick(target: string): void {
  pruneExpired()
  picks.set(keyOf(target), Date.now() + EXPORT_TOKEN_TTL_MS)
}

/**
 * True once for a path the native dialog returned in the last 10 minutes.
 */
export function consumeNativePick(target: string): boolean {
  pruneExpired()

  const key = keyOf(target)

  if (!picks.has(key)) {
    return false
  }

  picks.delete(key)

  return true
}

function pruneExpired(): void {
  const now = Date.now()

  for (const [key, expiresAt] of picks) {
    if (expiresAt <= now) {
      picks.delete(key)
    }
  }
}
