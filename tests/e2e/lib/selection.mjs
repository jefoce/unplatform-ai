/**
 * Parses a comma separated --case filter list.
 */
export function parseCaseFilters(value) {
  if (value === undefined) {
    return null
  }

  return value
    .split(',')
    .map((part) => {
      return part.trim()
    })
    .filter((part) => {
      return part !== ''
    })
}

/**
 * True when a case name contains any filter, or when there is no filter.
 */
export function matchesCaseFilters(name, filters) {
  if (filters === null) {
    return true
  }

  return filters.some((filter) => {
    return name.includes(filter)
  })
}

/**
 * Parses --repeat=N, defaulting to one run per case.
 */
export function parseRepeat(value) {
  if (value === undefined || value.trim() === '') {
    return 1
  }

  const count = Number(value)

  if (!Number.isInteger(count) || count < 1) {
    throw new Error(`Bad --repeat: ${value}`)
  }

  return count
}

/**
 * Parses --part=i/n into a zero-based part index and the part count.
 */
export function parsePart(value) {
  if (value === undefined || value.trim() === '') {
    return null
  }

  const match = /^(\d+)\/(\d+)$/.exec(value.trim())

  if (match === null) {
    throw new Error(`Bad --part: ${value}`)
  }

  const part = Number(match[1])
  const count = Number(match[2])

  if (count < 1 || part < 1 || part > count) {
    throw new Error(`Bad --part: ${value}`)
  }

  return { index: part - 1, count }
}

/**
 * Solo tracing cases run in the first part only.
 */
export function selectSoloForPart(params) {
  const { entries, part } = params

  if (part === null || part.index === 0) {
    return entries
  }

  return []
}
