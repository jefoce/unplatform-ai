import type { z } from 'zod'

import type { FrameSlotsSchema, GeneratorTab, JobStatus } from './schemas/generation-record'
import type { SecretName } from './secret-names'
import type { SecretProbeState, SecretPrompt, SecretStorageChoice } from './secrets/keychain-access'

/**
 * Start and end frame data URLs.
 */
export type FrameSlots = z.infer<typeof FrameSlotsSchema>

export const ACTIVE_STATUSES: JobStatus[] = ['submitting', 'pending', 'in_progress']

/**
 * True when a generation record status still runs.
 */
export function isGenerationActiveStatus(status: JobStatus): boolean {
  return ACTIVE_STATUSES.includes(status)
}

export const TERMINAL_STATUSES: readonly JobStatus[] = [
  'completed',
  'failed',
  'cancelled',
  'expired',
]

export const HISTORY_MODES = ['all', 'text', 'frames', 'references'] as const

export type HistoryMode = (typeof HISTORY_MODES)[number]

export const STATUS_FILTERS = ['all', 'done', 'active', 'failed'] as const

export type StatusFilter = (typeof STATUS_FILTERS)[number]

export type ResolutionFilter = string
export type AspectFilter = string

export const AUDIO_FILTERS = ['any', 'on', 'off'] as const

export type AudioFilter = (typeof AUDIO_FILTERS)[number]

export const ORIGIN_FILTERS = ['all', 'tools'] as const

export type OriginFilter = (typeof ORIGIN_FILTERS)[number]

export interface HistoryFilters {
  q?: string
  model?: string
  favorite?: boolean
  edited?: boolean
  status?: StatusFilter
  tab?: GeneratorTab | 'all'
  mode?: HistoryMode
  resolution?: ResolutionFilter
  aspect?: AspectFilter
  audio?: AudioFilter
  origin?: OriginFilter
}

export const ACCOUNT_SOURCES = ['management', 'key', 'mock', 'none'] as const

export type AccountSource = (typeof ACCOUNT_SOURCES)[number]

export interface CreditsInfo {
  balance: number | null
  keyLimitRemaining: number | null
  keyLimit: number | null

  /** When the key ends. Null when it has no end, or nobody said. */
  keyExpiresAt: string | null
  usageDaily: number | null
  usageMonthly: number | null
  localSpent: number
  localSpentUnknown: number
  source: AccountSource
  fetchedAt: string
  isReachable: boolean

  /** The API key itself is not valid. A bad management key does not count. */
  isKeyRefused: boolean
  error?: string
}

/**
 * OS dialog support for the current server.
 */
export interface SystemCapabilities {
  chooseFiles: boolean
  chooseFolder: boolean
  platform: string
  mockTools: boolean
}

export const SECRET_SOURCES = ['env', 'keychain', 'file'] as const

export type SecretSource = (typeof SECRET_SOURCES)[number]

export interface SecretKeyStatus {
  set: boolean
  source: SecretSource | null
  hint: string | null
}

export type SecretBackendKind = Exclude<SecretSource, 'env'> | null

/**
 * Stored key status, without values.
 */
export interface SecretStatus {
  backend: SecretBackendKind
  loading: boolean
  loaded: boolean
  isReading: boolean
  loadError: string | null
  keys: Record<SecretName, SecretKeyStatus>
  probeState: SecretProbeState | null
  prompt: SecretPrompt | null
  restoreAvailable: boolean
  denied: boolean
  requiresFileConsent: boolean
  storage: SecretStorageChoice
  storageChoice: SecretStorageChoice
  os: string
  fileWarning: string | null

  /** Previous storage that may still hold old key copies. */
  leftover: SecretStorageChoice | null
}

/**
 * Result of a stored credential test.
 */
export interface TestResult {
  ok: boolean
  mock?: boolean
  label?: string
  error?: string
}
