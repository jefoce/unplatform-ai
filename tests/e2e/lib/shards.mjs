/**
 * Splits one width's cases into shards.
 * Files stay whole and keep their order inside a shard. Files go to the least
 * loaded shard by last duration, or round-robin in file order without timings.
 */
export function planShards(params) {
  const { entries, shardCount, durations } = params
  const files = []

  for (const entry of entries) {
    if (!files.includes(entry.file)) {
      files.push(entry.file)
    }
  }

  const assignment = assignFiles({ files, shardCount, durations })
  const shards = []

  for (let index = 0; index < shardCount; index += 1) {
    const shardEntries = entries.filter((entry) => {
      return assignment.get(entry.file) === index
    })

    if (shardEntries.length > 0) {
      shards.push({ index: shards.length, entries: shardEntries })
    }
  }

  return shards
}

function assignFiles(params) {
  const { files, shardCount, durations } = params
  const assignment = new Map()
  const hasTimings = files.some((file) => {
    return (durations.get(file) ?? 0) > 0
  })

  if (!hasTimings) {
    for (let index = 0; index < files.length; index += 1) {
      assignment.set(files[index], index % shardCount)
    }

    return assignment
  }

  const totals = new Array(shardCount).fill(0)
  const ordered = [...files].sort((left, right) => {
    return (durations.get(right) ?? 0) - (durations.get(left) ?? 0)
  })

  for (const file of ordered) {
    let target = 0

    for (let index = 1; index < shardCount; index += 1) {
      if (totals[index] < totals[target]) {
        target = index
      }
    }

    assignment.set(file, target)
    totals[target] += durations.get(file) ?? 0
  }

  return assignment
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

  return value.filter((row) => {
    return (
      typeof row?.file === 'string' &&
      typeof row?.case === 'string' &&
      Number.isFinite(row?.width) &&
      Number.isFinite(row?.ms)
    )
  })
}

function timingKey(row) {
  return `${String(row.width)}|${row.file}|${row.case}`
}
