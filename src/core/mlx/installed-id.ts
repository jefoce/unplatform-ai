const ID_MAX = 60
const HASH_BASE = 36

/** FNV-1a, 32 bit. It only tells long names apart, and protects nothing. */
function shortHash(text: string): string {
  let hash = 0x811c9dc5

  for (const byte of new TextEncoder().encode(text)) {
    hash = Math.imul(hash ^ byte, 0x01000193)
  }

  return (hash >>> 0).toString(HASH_BASE)
}

/**
 * `owner/Name-4bit` as an id that is safe in a path and in the protocol.
 * A long name keeps its start and gets a hash, because variants often differ only at the end.
 */
export function modelIdOf(name: string): string {
  const id = name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '')

  if (id.length <= ID_MAX) {
    return id
  }

  const hash = shortHash(name)
  const start = id.slice(0, ID_MAX - hash.length - 1).replace(/-$/, '')

  return `${start}-${hash}`
}

/** One repo can hold many LoRAs, so the file is part of the id. */
export function loraIdOf(repoId: string, path: string): string {
  return modelIdOf(`${repoId}-${path.replace(/\.safetensors$/, '')}`)
}
