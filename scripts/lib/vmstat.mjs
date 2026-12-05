const PAGE_SIZE_PATTERN = /page size of (\d+) bytes/
const VM_STAT_LINE_PATTERN = /^Pages ([\w ()]+):\s+(\d+)\./gm

const USED_PAGE_KEYS = new Set(['active', 'wired down', 'occupied by compressor'])

/**
 * Parses the active, wired and compressor pages of vm_stat into bytes.
 * Returns null when the page size line is missing.
 */
export function parseVmStat(text) {
  const pageSize = PAGE_SIZE_PATTERN.exec(text)?.[1]

  if (pageSize === undefined) {
    return null
  }

  let pages = 0

  for (const match of text.matchAll(VM_STAT_LINE_PATTERN)) {
    const name = match[1]
    const count = match[2]

    if (name !== undefined && count !== undefined && USED_PAGE_KEYS.has(name)) {
      pages += Number(count)
    }
  }

  return pages * Number(pageSize)
}

/**
 * Highest sample minus the baseline, zero when there are no samples.
 */
export function peakOverBaseline(samples, baseline) {
  if (samples.length === 0) {
    return 0
  }

  return Math.max(...samples) - baseline
}
