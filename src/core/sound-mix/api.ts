import { z } from 'zod'

import { SoundMixSchema } from './mix'

/** A video in History. */
export const SoundTargetSchema = z.object({
  recordId: z.uuid(),

  /** Version on screen. Null takes the cover. */
  versionId: z.uuid().nullable(),
})

export type SoundTarget = z.infer<typeof SoundTargetSchema>

export const SoundMixBodySchema = z.object({ target: SoundTargetSchema, mix: SoundMixSchema })

/** What the panel needs before it can show its values. */
export const SoundMixStateSchema = z.object({ hasAudio: z.boolean(), mix: SoundMixSchema })

export type SoundMixState = z.infer<typeof SoundMixStateSchema>

/** One file of the split sound. `startSec` is where the original starts in it. */
export const SoundMixPartSchema = z.object({ sourceRef: z.string(), startSec: z.number() })

export type SoundMixPart = z.infer<typeof SoundMixPartSchema>

/**
 * Answer of a finished save. `isComplete` is false when the version is saved, but a reference
 * to it still has the earlier sound.
 */
export const SoundMixResultSchema = z.object({ isComplete: z.boolean() })

export type SoundMixResult = z.infer<typeof SoundMixResultSchema>
