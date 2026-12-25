import { z } from 'zod'

import { LORA_ROLES } from './lora-roles'
import data from './popular-loras.json'

/** Groups of the Add LoRA window, in its order. */
export const LORA_GROUPS = [
  'reference',
  'speed',
  'realism',
  'detail',
  'style',
  'camera',
  'motion',
  'tool',
] as const

export type LoraGroup = (typeof LORA_GROUPS)[number]

/** A popular LoRA with the settings its author gives. */
const PopularLoraSchema = z.object({
  title: z.string(),
  group: z.enum(LORA_GROUPS),

  /** Original models it was made for, in lower case. */
  bases: z.array(z.string()).min(1).readonly(),
  repoId: z.string(),
  revision: z.string(),
  path: z.string(),
  bytes: z.number().int().positive(),

  /** Scale its author recommends. This is 100% in the app. */
  scale: z.number().default(1),

  /** Words the prompt needs for it to act. */
  trigger: z.string().nullable().default(null),

  /** Set by speed LoRAs. Null keeps what the model uses. */
  steps: z.number().int().nullable().default(null),
  guidance: z.number().nullable().default(null),
  scheduler: z.string().nullable().default(null),

  /** Noise levels it was trained on, down to 0. Null keeps the model's own. */
  sigmas: z.array(z.number()).readonly().nullable().default(null),

  role: z.enum(LORA_ROLES).nullable().default(null),

  /** Adds fresh noise after every step, the way its author trained it. */
  isRenoised: z.boolean().default(false),

  /** Works only while the noise level is at least this, and is switched off after. */
  minSigma: z.number().nullable().default(null),

  /** The site gives the file only to a signed-in user, so its content was never checked. */
  needsKey: z.boolean().default(false),
})

export type PopularLora = z.infer<typeof PopularLoraSchema>

/**
 * Popular LoRAs per model, by downloads and likes on Civitai and Hugging Face, 2026-12-23.
 * The layer names of every file were matched with the engine, except those with `needsKey`.
 * Left out: adult content, real people, face swaps, watermark removal and huge collections.
 */
export const POPULAR_LORAS: readonly PopularLora[] = z.array(PopularLoraSchema).parse(data)
