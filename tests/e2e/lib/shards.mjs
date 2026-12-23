import { normalizeCasePath } from './case-path.mjs'

/**
 * Splits one width's cases into shards.
 * Files stay whole and keep their order inside a shard. Files go to the least
 * loaded shard by last duration. A file without a timing uses the median total,
 * and round-robin applies only when no file has one.
 */
export function planShards(params) {
  const { entries, shardCount, durations } = params
  const files = []

  for (const entry of entries) {
    if (!files.includes(entry.file)) {
      files.push(entry.file)
    }
  }

  const defaultMs = medianDuration(durations)
  const assignment = assignFiles({ files, shardCount, durations, defaultMs })
  const shards = []

  for (let index = 0; index < shardCount; index += 1) {
    const shardEntries = entries.filter((entry) => {
      return assignment.get(entry.file) === index
    })

    if (shardEntries.length > 0) {
      const shardFiles = new Set(
        shardEntries.map((entry) => {
          return entry.file
        }),
      )
      let ms = 0

      for (const file of shardFiles) {
        ms += durationOf(file, durations, defaultMs)
      }

      shards.push({ index: shards.length, entries: shardEntries, ms })
    }
  }

  return shards
}

/**
 * Keeps the files assigned to one part of a balanced split.
 */
export function selectPartEntries(params) {
  const { entries, partIndex, partCount, durations } = params

  if (partCount < 2) {
    return entries
  }

  const files = []

  for (const entry of entries) {
    if (!files.includes(entry.file)) {
      files.push(entry.file)
    }
  }

  const defaultMs = medianDuration(durations)
  const assignment = assignFiles({ files, shardCount: partCount, durations, defaultMs })

  return entries.filter((entry) => {
    return assignment.get(entry.file) === partIndex
  })
}

function assignFiles(params) {
  const { files, shardCount, durations, defaultMs } = params
  const assignment = new Map()
  const hasTimings = files.some((file) => {
    return durations.has(file)
  })

  if (!hasTimings) {
    for (let index = 0; index < files.length; index += 1) {
      assignment.set(files[index], index % shardCount)
    }

    return assignment
  }

  const totals = new Array(shardCount).fill(0)
  const ordered = [...files].sort((left, right) => {
    return durationOf(right, durations, defaultMs) - durationOf(left, durations, defaultMs)
  })

  for (const file of ordered) {
    let target = 0

    for (let index = 1; index < shardCount; index += 1) {
      if (totals[index] < totals[target]) {
        target = index
      }
    }

    assignment.set(file, target)
    totals[target] += durationOf(file, durations, defaultMs)
  }

  return assignment
}

function durationOf(file, durations, defaultMs) {
  return durations.has(file) ? durations.get(file) : defaultMs
}

/**
 * Median of the known per-file totals, the placeholder for a file without one.
 */
function medianDuration(durations) {
  const known = [...durations.values()].sort((left, right) => {
    return left - right
  })

  if (known.length === 0) {
    return 0
  }

  return known[Math.floor(known.length / 2)]
}

/**
 * Sums the last duration per file for one width.
 */
export function timingsByFile(rows, width) {
  const totals = new Map()

  for (const row of rows) {
    if (row.width === width) {
      totals.set(row.file, (totals.get(row.file) ?? 0) + row.ms)
    }
  }

  return totals
}

/**
 * Merges timing rows. The newer duration of a case wins.
 */
export function mergeTimings(previous, rows) {
  const merged = new Map()

  for (const row of previous) {
    merged.set(timingKey(row), row)
  }

  for (const row of rows) {
    merged.set(timingKey(row), row)
  }

  return [...merged.values()].sort((left, right) => {
    return (
      left.width - right.width ||
      left.file.localeCompare(right.file) ||
      left.case.localeCompare(right.case)
    )
  })
}

/**
 * Keeps the rows with the expected shape and drops anything stale.
 */
export function parseTimings(value) {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .filter((row) => {
      return (
        typeof row?.file === 'string' &&
        typeof row?.case === 'string' &&
        Number.isFinite(row?.width) &&
        Number.isFinite(row?.ms)
      )
    })
    .map((row) => {
      return { ...row, file: normalizeCasePath(row.file) }
    })
}

function timingKey(row) {
  return `${String(row.width)}|${normalizeCasePath(row.file)}|${row.case}`
}
