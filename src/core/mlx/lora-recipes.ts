import { civitaiPageUrl, isCivitaiRepo } from './civitai'
import { POPULAR_LORAS, type PopularLora } from './popular-loras'

/** Popular LoRAs made for one original model. */
export function popularLorasOf(base: string): PopularLora[] {
  return POPULAR_LORAS.filter((lora) => {
    return lora.bases.includes(base.toLowerCase())
  })
}

/** Page of the pinned version, to check it the way a pasted link is checked. */
export function linkOfLora(lora: PopularLora): string {
  if (isCivitaiRepo(lora.repoId)) {
    return civitaiPageUrl(lora.repoId, lora.revision)
  }

  return `https://huggingface.co/${lora.repoId}/tree/${lora.revision}`
}

/** The entry behind a file the user picks, however they found it. */
export function popularLoraOf(repoId: string, path: string): PopularLora | null {
  return (
    POPULAR_LORAS.find((lora) => {
      return lora.repoId.toLowerCase() === repoId.toLowerCase() && lora.path === path
    }) ?? null
  )
}
