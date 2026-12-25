import { isEmpty } from 'lodash-es'

/** The pack cuts ids to this length. */
const MAX_ID_CHARS = 64
const SUFFIX = 'unplatform'

/** The id our pack derives from a file name. Same rule as `slugify` in the pack. */
export function exportId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '')
    .slice(0, MAX_ID_CHARS)

  if (isEmpty(slug)) {
    return 'workflow'
  }

  return slug
}

/** First free id. The number always fits inside the limit. */
export function uniqueId(name: string, taken: ReadonlySet<string>): string {
  const base = exportId(name)
  let id = base

  for (let count = 2; taken.has(id); count += 1) {
    const end = `-${String(count)}`

    id = `${base.slice(0, MAX_ID_CHARS - end.length)}${end}`
  }

  return id
}

/**
 * File name for the copy, without `.json`.
 * Two names can give the pack the same id, so the id is what has to be free, not only the name.
 */
export function copyName(fileName: string, existing: readonly string[]): string {
  const taken = new Set(existing.map(exportId))
  const room = MAX_ID_CHARS - SUFFIX.length - 5
  const short = fileName.trim().slice(0, room).trim()

  for (let count = 1; ; count += 1) {
    let label = 'Unplatform'

    if (count > 1) {
      label = `Unplatform ${String(count)}`
    }

    const name = `${short} (${label})`.trim()

    if (!taken.has(exportId(name))) {
      return name
    }
  }
}
