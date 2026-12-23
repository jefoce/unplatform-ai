import 'server-only'

import { createReadStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createGunzip } from 'node:zlib'

import { isEmpty, isNil } from 'lodash-es'

import { ENGINE_PACK_MAX_EXTRACTED_BYTES } from '@/core/constants'

import { EnginePackError } from './errors'
import {
  type ArchiveHeader,
  DIRECTORY_TYPE,
  LINK_TYPES,
  normalizeEntryName,
  paddingFor,
  parseHeader,
  REGULAR_TYPES,
  TAR_BLOCK_BYTES,
  validateEntryName,
} from './tar-format'

interface ActiveFile {
  name: string
  file: string
  handle: fs.FileHandle
}

interface ExtractParams {
  archivePath: string
  destDir: string
  files: readonly string[]
  maxExtractedBytes?: number
}

/**
 * Reads a gzipped ustar archive and writes only the wanted basenames flat.
 * Other entries are skipped, links included: the ONNX Runtime archive ships version links.
 * Unsafe names and a link in place of a wanted file are rejected.
 */
export async function extractEnginePackArchive(params: ExtractParams): Promise<void> {
  const { archivePath, destDir, files } = params

  const extractor = new PackExtractor({
    destDir,
    wanted: new Set(files),
    required: files,
    maxExtractedBytes: params.maxExtractedBytes ?? ENGINE_PACK_MAX_EXTRACTED_BYTES,
  })

  await fs.mkdir(destDir, { recursive: true, mode: 0o755 })

  try {
    const stream = createReadStream(archivePath).pipe(createGunzip())

    for await (const chunk of stream) {
      await extractor.write(chunk as Buffer)
    }
  } catch (error) {
    await extractor.close()

    if (error instanceof EnginePackError) {
      throw error
    }

    throw new EnginePackError('file', 'Archive could not be decompressed')
  }

  if (!extractor.isComplete()) {
    await extractor.close()

    throw new EnginePackError('file', 'Archive is truncated')
  }

  extractor.verifyRequired()
}

interface PackExtractorParams {
  destDir: string
  wanted: ReadonlySet<string>
  required: readonly string[]
  maxExtractedBytes: number
}

class PackExtractor {
  private readonly destDir: string
  private readonly wanted: ReadonlySet<string>
  private readonly required: readonly string[]
  private readonly maxExtractedBytes: number
  private readonly found = new Set<string>()
  private readonly seenNames = new Set<string>()
  private pending: Buffer = Buffer.alloc(0)
  private header: ArchiveHeader | null = null
  private remaining = 0
  private padding = 0
  private active: ActiveFile | null = null
  private extractedBytes = 0
  private stopped = false

  constructor(params: PackExtractorParams) {
    const { destDir, wanted, required, maxExtractedBytes } = params

    this.destDir = destDir
    this.wanted = wanted
    this.required = required
    this.maxExtractedBytes = maxExtractedBytes
  }

  async write(chunk: Buffer): Promise<void> {
    let data = chunk

    if (!isEmpty(this.pending)) {
      data = Buffer.concat([this.pending, chunk])
    }

    this.pending = Buffer.alloc(0)

    while (!isEmpty(data)) {
      if (this.stopped) {
        return
      }

      data = await this.consume(data)
    }
  }

  async close(): Promise<void> {
    if (isNil(this.active)) {
      return
    }

    await this.active.handle.close().catch(() => {})
    this.active = null
  }

  isComplete(): boolean {
    if (this.stopped) {
      return true
    }

    return isNil(this.header) && isEmpty(this.pending)
  }

  verifyRequired(): void {
    for (const name of this.required) {
      if (!this.found.has(name)) {
        throw new EnginePackError('file', `Engine pack archive is missing ${name}`)
      }
    }
  }

  private async consume(data: Buffer): Promise<Buffer> {
    if (isNil(this.header)) {
      return this.readHeader(data)
    }

    if (this.remaining > 0) {
      return this.writeBody(data)
    }

    if (this.padding > 0) {
      return this.skipPadding(data)
    }

    await this.closeActive()
    this.header = null

    return data
  }

  private skipPadding(data: Buffer): Buffer {
    const skip = Math.min(this.padding, data.length)

    this.padding -= skip

    if (this.padding === 0) {
      this.header = null
    }

    return data.subarray(skip)
  }

  private async readHeader(data: Buffer): Promise<Buffer> {
    if (data.length < TAR_BLOCK_BYTES) {
      this.pending = data

      return Buffer.alloc(0)
    }

    const header = parseHeader(data.subarray(0, TAR_BLOCK_BYTES))
    const rest = data.subarray(TAR_BLOCK_BYTES)

    if (isNil(header)) {
      this.stopped = true

      return Buffer.alloc(0)
    }

    await this.beginEntry(header)

    if (this.remaining === 0 && this.padding === 0) {
      await this.closeActive()
      this.header = null
    }

    return rest
  }

  private async beginEntry(header: ArchiveHeader): Promise<void> {
    validateEntryName(header.name)

    this.header = header
    this.remaining = header.size
    this.padding = paddingFor(header.size)

    if (LINK_TYPES.has(header.type)) {
      this.assertUnwantedLink(header.name)

      return
    }

    if (header.type === DIRECTORY_TYPE || !REGULAR_TYPES.has(header.type)) {
      return
    }

    const normalized = normalizeEntryName(header.name)

    if (this.seenNames.has(normalized)) {
      throw new EnginePackError('file', `Archive contains a duplicate entry ${header.name}`)
    }

    this.seenNames.add(normalized)

    const base = path.posix.basename(normalized)

    if (!this.wanted.has(base)) {
      return
    }

    await this.openWanted(base, header.size)
  }

  /**
   * A link is never written, so only one that replaces a wanted file is a problem.
   */
  private assertUnwantedLink(name: string): void {
    if (this.wanted.has(path.posix.basename(normalizeEntryName(name)))) {
      throw new EnginePackError('file', 'Archive entry is a link')
    }
  }

  private async openWanted(base: string, size: number): Promise<void> {
    if (this.found.has(base)) {
      throw new EnginePackError('file', `Archive contains a duplicate file ${base}`)
    }

    if (this.extractedBytes + size > this.maxExtractedBytes) {
      throw new EnginePackError('file', 'Archive expands beyond the limit')
    }

    this.extractedBytes += size
    this.found.add(base)

    const file = path.join(this.destDir, base)
    const handle = await fs.open(file, 'wx', 0o755)

    this.active = { name: base, file, handle }
  }

  private async writeBody(data: Buffer): Promise<Buffer> {
    const take = Math.min(this.remaining, data.length)
    const piece = data.subarray(0, take)

    if (!isNil(this.active)) {
      await this.active.handle.writeFile(piece)
    }

    this.remaining -= take

    if (this.remaining === 0) {
      await this.closeActive()

      if (this.padding === 0) {
        this.header = null
      }
    }

    return data.subarray(take)
  }

  private async closeActive(): Promise<void> {
    if (isNil(this.active)) {
      return
    }

    const { file, handle } = this.active

    this.active = null
    await handle.close()

    // Windows ignores POSIX mode bits and files need no exec bit.
    if (process.platform !== 'win32') {
      await fs.chmod(file, 0o755)
    }
  }
}
