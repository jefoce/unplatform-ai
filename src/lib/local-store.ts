import { isNil } from 'lodash-es'
import type { ZodType } from 'zod'

interface LocalRead<T> {
  // False when storage is unavailable (SSR, private mode, denied access).
  ok: boolean
  value: T | null
}

/**
 * Reads a JSON value and validates it with `schema`.
 * Parse and schema failures return `{ ok: true, value: null }`.
 */
export function readLocal<T>(key: string, schema: ZodType<T>): LocalRead<T> {
  if (typeof window === 'undefined') {
    return { ok: false, value: null }
  }

  let raw: string | null

  try {
    raw = window.localStorage.getItem(key)
  } catch {
    return { ok: false, value: null }
  }

  if (isNil(raw)) {
    return { ok: true, value: null }
  }

  try {
    const parsed: unknown = JSON.parse(raw)
    const result = schema.safeParse(parsed)

    const value = result.success ? result.data : null

    return { ok: true, value }
  } catch {
    return { ok: true, value: null }
  }
}

/**
 * Writes a JSON value. False when storage is full or not allowed, which most
 * callers can ignore.
 */
export function writeLocal(key: string, value: unknown): boolean {
  if (typeof window === 'undefined') {
    return false
  }

  try {
    window.localStorage.setItem(key, JSON.stringify(value))

    return true
  } catch {
    return false
  }
}

/**
 * Stored keys that start with `prefix`, in no fixed order.
 */
export function localKeys(prefix: string): string[] {
  if (typeof window === 'undefined') {
    return []
  }

  try {
    return Object.keys(window.localStorage).filter((key) => {
      return key.startsWith(prefix)
    })
  } catch {
    return []
  }
}

/**
 * Reads a raw stored string, or null when storage is unavailable.
 */
export function readLocalString(key: string): string | null {
  if (typeof window === 'undefined') {
    return null
  }

  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

/**
 * Writes a raw stored string.
 * Quota and private-mode failures are ignored.
 */
export function writeLocalString(key: string, value: string): void {
  if (typeof window === 'undefined') {
    return
  }

  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Storage can be unavailable or full.
  }
}

/**
 * Removes a raw stored string.
 * Storage failures are ignored.
 */
export function removeLocalString(key: string): void {
  if (typeof window === 'undefined') {
    return
  }

  try {
    window.localStorage.removeItem(key)
  } catch {
    // Storage can be unavailable.
  }
}

/**
 * Moves a raw stored value to a new key.
 * Does nothing when the new key has a value or the old key is absent.
 */
export function moveLocal(from: string, to: string): void {
  if (typeof window === 'undefined') {
    return
  }

  try {
    const value = window.localStorage.getItem(from)

    if (isNil(value) || !isNil(window.localStorage.getItem(to))) {
      return
    }

    window.localStorage.setItem(to, value)
    window.localStorage.removeItem(from)
  } catch {
    // Storage can be unavailable or full.
  }
}
