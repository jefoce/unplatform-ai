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

export interface RestoreRequest {
  recordId: string
  fromVersionId?: string
  kind: RestoreKind
}
