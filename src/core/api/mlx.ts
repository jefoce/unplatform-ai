import { z } from 'zod'

import { MLX_ICON_KEYS, MlxNameSchema } from '../mlx/installed-model'

export const MlxCheckBodySchema = z.object({ link: z.string().trim().min(1).max(400) })

export const MlxAddBodySchema = z.object({
  link: z.string().trim().min(1).max(400),

  /** Commit the window showed, so the user gets exactly what was checked. */
  revision: z.string().regex(/^[0-9a-f]{40}$/),
  name: MlxNameSchema,
  icon: z.enum(MLX_ICON_KEYS),
  hasAcceptedLicense: z.boolean(),
})

export type MlxAddBody = z.infer<typeof MlxAddBodySchema>

export const MlxEditBodySchema = z.object({ name: MlxNameSchema, icon: z.enum(MLX_ICON_KEYS) })

export type MlxEditBody = z.infer<typeof MlxEditBodySchema>
