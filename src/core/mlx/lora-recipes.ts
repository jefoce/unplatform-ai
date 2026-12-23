import { POPULAR_LORAS, type PopularLora } from './popular-loras'

/** Popular LoRAs made for one original model. */
export function popularLorasOf(base: string): PopularLora[] {
  return POPULAR_LORAS.filter((lora) => {
    return lora.bases.includes(base.toLowerCase())
  })
}

/** The entry behind a file the user picks, however they found it. */
export function popularLoraOf(repoId: string, path: string): PopularLora | null {
  return (
    POPULAR_LORAS.find((lora) => {
      return lora.repoId.toLowerCase() === repoId.toLowerCase() && lora.path === path
    }) ?? null
  )
}
