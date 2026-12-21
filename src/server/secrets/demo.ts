import 'server-only'

import type { SecretName } from '@/core/secret-names'

import { demoSecretSnapshot } from '../demo/fixtures'
import type { SecretBackend } from './types'

/**
 * In-memory backend for demo mode.
 * It never reaches the keychain or the desktop parent bridge.
 */
export function demoBackend(): SecretBackend {
  const values = new Map<SecretName, string>(
    Object.entries(demoSecretSnapshot()) as [SecretName, string][],
  )

  return {
    kind: 'file',
    probe: async () => {
      return { state: 'has-access', names: [] }
    },
    getAll: async () => {
      return Object.fromEntries(values)
    },
    get: async (name) => {
      return values.get(name) ?? null
    },
    set: async (name, value) => {
      values.set(name, value)
    },
    remove: async (name) => {
      values.delete(name)
    },
  }
}
