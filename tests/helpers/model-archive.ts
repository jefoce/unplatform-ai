import { createHash } from 'node:crypto'
import { zstdCompressSync } from 'node:zlib'

const BLOCK = 512

export interface TarInput {
  name: string
  body?: Buffer | string
  type?: string
}

export interface ModelArchive {
  archive: Buffer
  sha256: string
  bytes: number
}

/**
 * Builds a deterministic ustar archive.
 * Entries are sorted, mtime is 0 and mode is 0644.
 */
export function buildTar(entries: readonly TarInput[]): Buffer {
  const sorted = [...entries].sort((left, right) => {
    return left.name.localeCompare(right.name)
  })

  const blocks: Buffer[] = []

  for (const entry of sorted) {
    const body = Buffer.from(entry.body ?? '')
    const header = Buffer.alloc(BLOCK)

    writeText(header, 0, 100, entry.name)
    writeOctal(header, 100, 8, 0o644)
    writeOctal(header, 108, 8, 0)
    writeOctal(header, 116, 8, 0)
    writeOctal(header, 124, 12, body.byteLength)
    writeOctal(header, 136, 12, 0)
    header.fill(0x20, 148, 156)
    writeText(header, 156, 1, entry.type ?? '0')
    writeText(header, 257, 6, 'ustar')
    writeText(header, 263, 2, '00')
    writeText(header, 265, 32, 'root')
    writeText(header, 297, 32, 'root')

    const checksum = header.reduce((sum, byte) => {
      return sum + byte
    }, 0)

    header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 'ascii')

    blocks.push(header)

    if (body.byteLength > 0) {
      blocks.push(body)

      const padding = Math.ceil(body.byteLength / BLOCK) * BLOCK - body.byteLength

      if (padding > 0) {
        blocks.push(Buffer.alloc(padding))
      }
    }
  }

  return Buffer.concat([...blocks, Buffer.alloc(BLOCK * 2)])
}

export function buildModelArchive(entries: readonly TarInput[]): ModelArchive {
  const archive = zstdCompressSync(buildTar(entries))

  return {
    archive,
    sha256: createHash('sha256').update(archive).digest('hex'),
    bytes: archive.byteLength,
  }
}

function writeText(header: Buffer, offset: number, length: number, value: string): void {
  header.write(value, offset, length, 'utf8')
}

function writeOctal(header: Buffer, offset: number, length: number, value: number): void {
  header.write(`${value.toString(8).padStart(length - 1, '0')}\0`, offset, length, 'ascii')
}
