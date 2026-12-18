import { isNil } from 'lodash-es'
import { z } from 'zod'

import { storedEnum } from '../schemas/stored-enum'

export const RESTORE_KINDS = ['faces', 'denoise', 'colorize'] as const

export const RestoreKindSchema = z.enum(RESTORE_KINDS)

export const StoredRestoreKindSchema = storedEnum(RESTORE_KINDS)

export type RestoreKind = (typeof RESTORE_KINDS)[number]

/**
 * Weight of the newest frame in the video Restore EMA. Half spans three frames.
 */
export const RESTORE_TEMPORAL_ALPHA = 0.5

/**
 * Mean absolute luma difference that starts a new scene and drops the smoothing state.
 */
export const RESTORE_SCENE_CUT_LUMA = 24

/**
 * Side of the downsampled luma the scene-cut check reads.
 */
export const RESTORE_SCENE_CUT_SIDE_PX = 16

/**
 * Primary built-in pack each Restore row runs.
 */
export const RESTORE_MODEL_BY_KIND = {
  faces: 'gfpgan-1-4',
  denoise: 'nafnet-sidd',
  colorize: 'ddcolor-tiny',
} as const satisfies Record<RestoreKind, string>

/**
 * Built-in packs each Restore row needs, in install order.
 * Faces needs the detector before the restorer.
 */
export const RESTORE_MODEL_IDS = {
  faces: ['yunet', RESTORE_MODEL_BY_KIND.faces],
  denoise: [RESTORE_MODEL_BY_KIND.denoise],
  colorize: [RESTORE_MODEL_BY_KIND.colorize],
} as const satisfies Record<RestoreKind, readonly string[]>

const RESTORE_TITLES = {
  faces: 'Faces',
  denoise: 'Denoise',
  colorize: 'Colorize',
} as const satisfies Record<RestoreKind, string>

const RESTORE_RUN_LABELS = {
  faces: 'Restore faces',
  denoise: 'Denoise',
  colorize: 'Colorize',
} as const satisfies Record<RestoreKind, string>

/**
 * Restore option that owns any of the given packs.
 * Null when no pack belongs to a Restore option.
 */
function restoreKindForModels(modelIds: readonly string[]): RestoreKind | null {
  for (const modelId of modelIds) {
    const kind = RESTORE_KINDS.find((candidate) => {
      return RESTORE_MODEL_IDS[candidate].some((id) => {
        return id === modelId
      })
    })

    if (!isNil(kind)) {
      return kind
    }
  }

  return null
}

/**
 * Plain label of one Restore option.
 */
export function restoreKindLabel(kind: RestoreKind | 'unknown'): string {
  if (kind === 'unknown') {
    return 'Unknown'
  }

  return RESTORE_TITLES[kind]
}

/**
 * Version label a finished Restore run writes.
 */
export function restoreRunLabel(kind: RestoreKind): string {
  return RESTORE_RUN_LABELS[kind]
}

/**
 * Dialog title for one Restore option.
 */
export function restoreTitleForKind(kind: RestoreKind): string {
  return `Download ${restoreKindLabel(kind)} model?`
}

/**
 * Every built-in pack one Restore model row downloads.
 */
export function restoreDownloadIdsFor(modelId: string): string[] {
  for (const kind of RESTORE_KINDS) {
    if (
      RESTORE_MODEL_IDS[kind].some((id) => {
        return id === modelId
      })
    ) {
      return [...RESTORE_MODEL_IDS[kind]]
    }
  }

  return [modelId]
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
