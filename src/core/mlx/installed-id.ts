const ID_MAX = 60

/** `owner/Name-4bit` as an id that is safe in a path and in the protocol. */
export function modelIdOf(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '')
    .slice(0, ID_MAX)
}

/** One repo can hold many LoRAs, so the file is part of the id. */
export function loraIdOf(repoId: string, path: string): string {
  return modelIdOf(`${repoId}-${path.replace(/\.safetensors$/, '')}`)
}
