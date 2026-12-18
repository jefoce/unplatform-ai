import { z } from 'zod'

import { type MaskDoc, MaskDocSchema } from '@/core/mask/areas'
import { PRESET_ICONS } from '@/core/presets/common/icon'
import { StoredImageInputSchema } from '@/core/schemas/image-record'

export const ImageDraftSchema = StoredImageInputSchema.omit({ maskRefIds: true }).extend({
  maskPrimaryImageId: z.string().nullable().default(null),
  maskDoc: MaskDocSchema.nullable().default(null),
  modelTitle: z.string().nullable().default(null),
  modelBadge: z.string().nullable().default(null),
  modelIcon: z.enum(PRESET_ICONS).default('sparkles'),
})

interface MaskDocField {
  maskDoc: MaskDoc | null
}

export type ImageDraft = Omit<z.infer<typeof ImageDraftSchema>, 'maskDoc'> & MaskDocField
