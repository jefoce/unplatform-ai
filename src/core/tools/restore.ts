import { z } from 'zod'

export const RESTORE_KINDS = ['faces', 'denoise', 'colorize'] as const

export const RestoreKindSchema = z.enum(RESTORE_KINDS)

type RestoreKind = (typeof RESTORE_KINDS)[number]

export interface RestoreRequest {
  recordId: string
  fromVersionId?: string
  kind: RestoreKind
}
