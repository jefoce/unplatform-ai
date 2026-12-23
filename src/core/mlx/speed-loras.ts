import type { PopularLora } from './popular-loras'
import { FLUX_SPEED_LORAS } from './speed-loras-flux'
import { MOSS_SPEED_LORAS } from './speed-loras-moss'
import { OTHER_SPEED_LORAS } from './speed-loras-other'
import { QWEN_SPEED_LORAS } from './speed-loras-qwen'

/**
 * LoRAs that make a model finish in fewer steps, popular on Civitai or Hugging Face, 2026-12-23.
 * Steps, strength and noise levels are what each author gives. Where a level list depends on the
 * image size, it is the one for 1024x1024. The tensor names were matched with the engine, except
 * for files with `needsKey`, which nobody can read without an account.
 */
export const SPEED_LORAS: readonly PopularLora[] = [
  ...FLUX_SPEED_LORAS,
  ...QWEN_SPEED_LORAS,
  ...MOSS_SPEED_LORAS,
  ...OTHER_SPEED_LORAS,
]
