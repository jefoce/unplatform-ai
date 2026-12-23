import 'server-only'

import { isEmpty } from 'lodash-es'

import { EnginePackError } from './errors'

const BLOCK = 512
const NAME_LENGTH = 100
const SIZE_OFFSET = 124
const SIZE_LENGTH = 12
const TYPE_OFFSET = 156
const PREFIX_OFFSET = 345
const PREFIX_LENGTH = 155

export const LINK_TYPES = new Set(['1', '2'])
export const DIRECTORY_TYPE = '5'
export const REGULAR_TYPES = new Set(['', '\0', '0'])
export const TAR_BLOCK_BYTES = BLOCK

export interface ArchiveHeader {
  name: string
  size: number
  type: string
}

export function parseHeader(block: Buffer): ArchiveHeader | null {
  if (isZeroBlock(block)) {
    return null
  }

  const name = readField(block, [0, NAME_LENGTH])
  const prefix = readField(block, [PREFIX_OFFSET, PREFIX_LENGTH])
  let fullName = name

  if (!isEmpty(prefix)) {
    fullName = `${prefix}/${name}`
  }

  const sizeText = readField(block, [SIZE_OFFSET, SIZE_LENGTH]).trim()
  let size = 0

  if (!isEmpty(sizeText)) {
    size = Number.parseInt(sizeText, 8)
  }

  const type = block.subarray(TYPE_OFFSET, TYPE_OFFSET + 1).toString('ascii')

  if (!Number.isFinite(size) || size < 0) {
    throw new EnginePackError('file', 'Archive entry has an invalid size')
  }

  return { name: fullName, size, type }
}

export function validateEntryName(name: string): void {
  if (isEmpty(name) || name.startsWith('/') || name.includes('\\') || /^[A-Za-z]:/.test(name)) {
    throw new EnginePackError('file', 'Archive entry has an unsafe path')
  }

  const hasParent = name.split('/').some((part) => {
    return part === '..' || part.includes('\0')
  })

  if (hasParent) {
    throw new EnginePackError('file', 'Archive entry has an unsafe path')
  }
}

export function normalizeEntryName(name: string): string {
  return name
    .split('/')
    .filter((part) => {
      return part !== '' && part !== '.'
    })
    .join('/')
}

export function paddingFor(size: number): number {
  const remainder = size % BLOCK

  if (remainder === 0) {
    return 0
  }

  return BLOCK - remainder
}

function readField(block: Buffer, range: readonly [number, number]): string {
  const [offset, length] = range
  const text = block.subarray(offset, offset + length).toString('utf8')
  const nullIndex = text.indexOf('\0')

  if (nullIndex === -1) {
    return text
  }

  return text.slice(0, nullIndex)
}

function isZeroBlock(block: Buffer): boolean {
  for (const byte of block) {
    if (byte !== 0) {
      return false
    }
  }

  return true
}
