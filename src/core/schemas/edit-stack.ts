import { z } from 'zod'

import { EDIT_VERSION_STATUSES } from '../edits/edit-stack-types'
import { VersionSoundSchema } from '../sound-mix/mix'
import { storedEnum } from './stored-enum'

const EditVersionSchema = z.object({
  id: z.string().min(1),
  parentId: z.string().min(1).nullable(),
  toolId: z.string().min(1),
  file: z.string().min(1),
  width: z.number().int().min(0),
  height: z.number().int().min(0),
  hasAlpha: z.boolean(),
  durationSec: z.number().min(0).optional(),
  masks: z.array(z.string().min(1)).optional(),
  epUsed: z.string().optional(),

  /**
   * Generation record behind a mask version, its details and its cost.
   */
  generationId: z.string().min(1).optional(),
  label: z.string().min(1),
  createdAt: z.string(),
  status: storedEnum(EDIT_VERSION_STATUSES),
  error: z.string().optional(),
  hidden: z.boolean().optional(),

  /**
   * Set while `file` has a mixed sound.
   */
  sound: VersionSoundSchema.optional(),
})

export type EditVersion = z.infer<typeof EditVersionSchema>

export const EditStackSchema = z.object({
  recordId: z.string().min(1),
  coverId: z.string().min(1),
  versions: z.array(EditVersionSchema),
})

export type EditStack = z.infer<typeof EditStackSchema>

export const EditsSummarySchema = z.object({
  count: z.number().int().min(0),
  coverId: z.string().min(1),
  hasAlpha: z.boolean().optional(),

  /**
   * File name of a cover with a mixed sound. Its address stays, so players need to see a change.
   */
  soundRev: z.string().optional(),

  /**
   * Creation time of the newest version, used as the History activity key.
   */
  lastVersionAt: z.string().optional(),
})

export type EditsSummary = z.infer<typeof EditsSummarySchema>
