import type { ToolRole } from '../tools/tool-types'
import type { ModelLicense } from './model-schema'

export const MODEL_INSTALL_STATES = [
  'absent',
  'downloading',
  'verifying',
  'installed',
  'failed',
] as const

export type ModelInstallState = (typeof MODEL_INSTALL_STATES)[number]

export const MODEL_ERROR_KINDS = ['no-space', 'network', 'checksum', 'host', 'file'] as const

export type ModelErrorKind = (typeof MODEL_ERROR_KINDS)[number]

export interface ModelInstallView {
  id: string
  toolRole: ToolRole
  title: string
  license: ModelLicense
  state: ModelInstallState
  bytesOnDisk: number
  totalBytes: number
  error: string | null
  errorKind: ModelErrorKind | null
}

export interface StorageSection {
  files: number
  bytes: number
}

export interface StorageCacheEntry {
  name: string
  files: number
  bytes: number
}

export interface StorageScan {
  models: StorageSection
  edits: StorageSection
  caches: StorageSection
  cacheEntries: StorageCacheEntry[]
}
