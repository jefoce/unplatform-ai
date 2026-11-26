import 'server-only'

import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import { promisify } from 'node:util'

import { isNil } from 'lodash-es'

const run = promisify(execFile)
const CACHE_MS = 2_000
const PAGE_SIZE_PATTERN = /page size of (\d+) bytes/
const VM_STAT_LINE_PATTERN = /^Pages ([\w ()]+):\s+(\d+)\./gm
const MEM_AVAILABLE_PATTERN = /^MemAvailable:\s+(\d+) kB/m

const AVAILABLE_VM_STAT_KEYS = new Set(['free', 'inactive', 'speculative', 'purgeable'])

interface CachedMemory {
  at: number
  bytes: number
}

let cached: CachedMemory | null = null
let hasLoggedFallback = false

/**
 * Bytes the OS can hand to another process.
 * macOS counts reclaimable pages, Linux reads MemAvailable.
 */
export async function availableMemoryBytes(): Promise<number> {
  const now = Date.now()

  if (!isNil(cached) && now - cached.at < CACHE_MS) {
    return cached.bytes
  }

  const bytes = await readAvailable()

  cached = { at: now, bytes }

  return bytes
}

async function readAvailable(): Promise<number> {
  if (process.platform === 'darwin') {
    const parsed = await readMacAvailable()

    if (!isNil(parsed)) {
      return parsed
    }
  }

  if (process.platform === 'linux') {
    const parsed = await readLinuxAvailable()

    if (!isNil(parsed)) {
      return parsed
    }
  }

  return fallback()
}

/**
 * Parses the vm_stat table into reclaimable bytes.
 * Exported for the fixture test.
 */
export function parseVmStatBytes(text: string): number | null {
  const pageSizeMatch = PAGE_SIZE_PATTERN.exec(text)
  const pageSize = pageSizeMatch?.[1]

  if (isNil(pageSize)) {
    return null
  }

  let pages = 0

  for (const match of text.matchAll(VM_STAT_LINE_PATTERN)) {
    const name = match[1]
    const count = match[2]

    if (!isNil(name) && !isNil(count) && AVAILABLE_VM_STAT_KEYS.has(name)) {
      pages += Number(count)
    }
  }

  if (!Number.isFinite(pages) || pages <= 0) {
    return null
  }

  return pages * Number(pageSize)
}

async function readMacAvailable(): Promise<number | null> {
  try {
    const { stdout } = await run('vm_stat')

    return parseVmStatBytes(stdout)
  } catch {
    return null
  }
}

async function readLinuxAvailable(): Promise<number | null> {
  try {
    const text = await fs.readFile('/proc/meminfo', 'utf8')
    const match = MEM_AVAILABLE_PATTERN.exec(text)
    const kilobytes = match?.[1]

    if (isNil(kilobytes)) {
      return null
    }

    return Number(kilobytes) * 1024
  } catch {
    return null
  }
}

function fallback(): number {
  if (!hasLoggedFallback) {
    hasLoggedFallback = true
    console.warn('Available memory probe failed, using os.freemem()')
  }

  return os.freemem()
}
