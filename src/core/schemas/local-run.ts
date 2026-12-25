import { z } from 'zod'

export const LOCAL_LORAS_MAX = 8

/** One LoRA and its strength. 100 is the full strength its author recommends. */
export const LocalLoraSchema = z.object({
  id: z.string().min(1).max(130),
  strength: z.number().int().min(0).max(100),
})

export type LocalLora = z.infer<typeof LocalLoraSchema>

/** Choices only a model on this Mac has: a saved preset and a mix of LoRAs. */
export const LocalRunSchema = z.object({
  preset: z.string().max(40).nullable(),
  loras: z.array(LocalLoraSchema).max(LOCAL_LORAS_MAX),
})

export type LocalRun = z.infer<typeof LocalRunSchema>
