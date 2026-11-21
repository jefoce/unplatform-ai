import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

import { ModelError } from './errors'

const BLOCK = 512
const NAME_LENGTH = 100
const PREFIX_LENGTH = 155
const MAX_EXTRACTED_SCALE = 2
// Covers tar headers, padding and the end marker for a small archive.
const TAR_OVERHEAD_BYTES = 1024 * 1024

export interface ArchiveEntry {
  name: string
  body: Buffer
}

/**
 * Reads a ustar buffer into regular files that sit at the archive root.
 * Absolute names, parent segments, symlinks and directories are rejected.
 */
export function parseTar(buffer: Buffer): ArchiveEntry[] {
  const entries: ArchiveEntry[] = []
  const names = new Set<string>()
  let offset = 0

  while (offset + BLOCK <= buffer.length) {
    const header = buffer.subarray(offset, offset + BLOCK)

    if (isZeroBlock(header)) {
      break
    }

    const name = readText(header.subarray(0, NAME_LENGTH))
    const prefix = readText(header.subarray(345, 345 + PREFIX_LENGTH))
    const type = String.fromCharCode(header[156] ?? 0)
    const size = readSize(header.subarray(124, 136))

    assertRootFile({ name, prefix, type })

    if (names.has(name)) {
      throw new ModelError('file', `Archive repeats the file ${name}`)
    }

    names.add(name)

    const start = offset + BLOCK
    const end = start + size

    if (end > buffer.length) {
      throw new ModelError('file', `Archive entry ${name} is truncated`)
    }

    entries.push({ name, body: buffer.subarray(start, end) })
    offset = start + Math.ceil(size / BLOCK) * BLOCK
  }

  return entries
}

interface ExtractArchiveParams {
  archivePath: string
  destDir: string
  archiveBytes: number
}

/**
 * Decompresses and extracts a `.tar.zst` into an empty directory.
 * The total file bytes stay below twice the compressed archive size.
 */
export async function extractArchive(params: ExtractArchiveParams): Promise<string[]> {
  const { archivePath, destDir, archiveBytes } = params
  const compressed = await fs.readFile(archivePath)

  let tar: Buffer

  try {
    tar = zstdDecompressSync(compressed, {
      maxOutputLength: archiveBytes * MAX_EXTRACTED_SCALE + TAR_OVERHEAD_BYTES,
    })
  } catch {
    throw new ModelError('file', 'Archive could not be decompressed')
  }

  const entries = parseTar(tar)
  const maxExtracted = archiveBytes * MAX_EXTRACTED_SCALE
  let extracted = 0

  for (const entry of entries) {
    extracted += entry.body.byteLength

    if (extracted > maxExtracted) {
      throw new ModelError('file', 'Archive expands beyond twice its download size')
    }
  }

  await fs.mkdir(destDir, { recursive: true, mode: 0o700 })

  for (const entry of entries) {
    await fs.writeFile(path.join(destDir, entry.name), entry.body, { flag: 'wx', mode: 0o600 })
  }

  return entries.map((entry) => {
    return entry.name
  })
}

interface RootFileParams {
  name: string
  prefix: string
  type: string
}

function assertRootFile(params: RootFileParams): void {
  const { name, prefix, type } = params

  if (name === '' || prefix !== '') {
    throw new ModelError('file', 'Archive entry is not at the archive root')
  }

  if (name.includes('/') || name.includes('\\') || name.startsWith('/')) {
    throw new ModelError('file', `Archive entry escapes the root: ${name}`)
  }

  if (name === '.' || name === '..') {
    throw new ModelError('file', `Archive entry escapes the root: ${name}`)
  }

  if (type !== '0' && type !== '\0') {
    throw new ModelError('file', `Archive entry ${name} is not a regular file`)
  }
}

function readText(field: Buffer): string {
  return field.toString('utf8').replace(/\0.*$/u, '')
}

function readSize(field: Buffer): number {
  const text = field.toString('ascii').replace(/\0.*$/u, '').trim()
  const size = Number.parseInt(text, 8)

  if (!Number.isFinite(size) || size < 0) {
    throw new ModelError('file', 'Archive entry has an invalid size')
  }

  return size
}

function isZeroBlock(block: Buffer): boolean {
  for (const byte of block) {
    if (byte !== 0) {
      return false
    }
  }

  return true
}
