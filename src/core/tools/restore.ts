import { isNil } from 'lodash-es'
import { z } from 'zod'

export const RESTORE_KINDS = ['faces', 'denoise', 'colorize'] as const

export const RestoreKindSchema = z.enum(RESTORE_KINDS)

export type RestoreKind = (typeof RESTORE_KINDS)[number]

/**
 * Built-in packs each Restore row needs, in install order.
 * Faces needs the detector before the restorer.
 */
export const RESTORE_MODEL_IDS = {
  faces: ['yunet', 'gfpgan-1-4'],
  denoise: ['nafnet-sidd'],
  colorize: ['ddcolor-tiny'],
} as const satisfies Record<RestoreKind, readonly string[]>

export const RESTORE_TITLES = {
  faces: 'Faces',
  denoise: 'Denoise',
  colorize: 'Colorize',
} as const satisfies Record<RestoreKind, string>

const RESTORE_KIND_BY_MODEL_ID: Record<string, RestoreKind> = {
  yunet: 'faces',
  'gfpgan-1-4': 'faces',
  'nafnet-sidd': 'denoise',
  'ddcolor-tiny': 'colorize',
}

/**
 * Restore option that owns any of the given packs.
 * Null when no pack belongs to a Restore option.
 */
export function restoreKindForModels(modelIds: readonly string[]): RestoreKind | null {
  for (const modelId of modelIds) {
    if (Object.hasOwn(RESTORE_KIND_BY_MODEL_ID, modelId)) {
      const kind = RESTORE_KIND_BY_MODEL_ID[modelId]

      if (!isNil(kind)) {
        return kind
      }
    }
  }

  return null
}

/**
 * Dialog title for one Restore option.
 */
export function restoreTitleForKind(kind: RestoreKind): string {
  return `Download ${RESTORE_TITLES[kind]} model?`
}

/**
 * Dialog title for the Restore option that needs the packs.
 * Null when the packs belong to another tool.
 */
export function restoreDownloadTitle(modelIds: readonly string[]): string | null {
  const kind = restoreKindForModels(modelIds)

  if (isNil(kind)) {
    return null
  }

  return restoreTitleForKind(kind)
}

/**
 * Failure reason for a pack whose installed marker does not match the pin.
 */
export function restoreChecksumMessage(modelId: string): string | null {
  const kind = restoreKindForModels([modelId])

  if (isNil(kind)) {
    return null
  }

  return `The ${RESTORE_TITLES[kind]} model didn't match its checksum. Download it again.`
}

export interface RestoreRequest {
  kind: RestoreKind
}
