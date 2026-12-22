import { isEmpty, isNil } from 'lodash-es'

import { isNonEmptyString } from '../guards'
import type { Dict } from '../utility-types'
import { MEDIA_KINDS, type MediaKind } from './media-types'

export const KIND_TITLE: Record<MediaKind, string> = {
  image: 'Image',
  video: 'Video',
  audio: 'Audio',
  unknown: 'Unknown',
}

export const kindFromTitle = (title: string): MediaKind | null => {
  return (
    MEDIA_KINDS.find((kind) => {
      return KIND_TITLE[kind] === title
    }) ?? null
  )
}

export type KindExtensions = Partial<Record<MediaKind, readonly string[]>>

const EXTENSIONS: Record<MediaKind, readonly string[]> = {
  image: ['jpg', 'jpeg', 'png', 'webp'],
  video: ['mp4', 'mov', 'webm'],
  audio: ['mp3', 'wav', 'm4a', 'aac', 'ogg'],
  unknown: [],
}

/**
 * Import-only formats, converted to JPEG before storage.
 */
export const IMPORT_EXTENSIONS: KindExtensions = { image: ['heic', 'heif'] }

const MIME_TYPES: Dict<string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
}

const normalizeExt = (ext: string): string => {
  return ext.trim().toLowerCase().replace(/^\./, '')
}

export function isImportExt(ext: string): boolean {
  const normalized = normalizeExt(ext)

  return MEDIA_KINDS.some((kind) => {
    const list = IMPORT_EXTENSIONS[kind]

    return !isNil(list) && list.includes(normalized)
  })
}

function importKindFromNormalized(normalized: string): MediaKind | null {
  return (
    MEDIA_KINDS.find((kind) => {
      const list = IMPORT_EXTENSIONS[kind]

      return !isNil(list) && list.includes(normalized)
    }) ?? null
  )
}

export function kindFromExt(ext: string): MediaKind | null {
  const normalized = normalizeExt(ext)

  return (
    MEDIA_KINDS.find((kind) => {
      return EXTENSIONS[kind].includes(normalized)
    }) ?? null
  )
}

/**
 * App formats first, then import-only formats.
 */
export function importKindFromExt(ext: string): MediaKind | null {
  const normalized = normalizeExt(ext)

  return kindFromExt(normalized) ?? importKindFromNormalized(normalized)
}

export function kindFromName(name: string): MediaKind | null {
  const dot = name.lastIndexOf('.')

  if (dot < 0) {
    return null
  }

  return kindFromExt(name.slice(dot + 1))
}

/**
 * App formats first, then import-only formats.
 */
export function importKindFromName(name: string): MediaKind | null {
  const dot = name.lastIndexOf('.')

  if (dot < 0) {
    return null
  }

  return importKindFromExt(name.slice(dot + 1))
}

interface ExtensionAllowedParams {
  kind: MediaKind
  ext: string
  extensions?: KindExtensions
}

interface FileInfo {
  name: string
  type: string
}

/**
 * Kind from the file name, then from the MIME type.
 */
export function kindFromFile(file: FileInfo): MediaKind | null {
  const byName = importKindFromName(file.name)

  if (!isNil(byName)) {
    return byName
  }

  const ext = Object.entries(MIME_TYPES).find(([, mime]) => {
    return mime === file.type
  })?.[0]

  if (!isNonEmptyString(ext)) {
    return null
  }

  return importKindFromExt(ext)
}

/**
 * True when the kind has no filter or the extension is listed.
 */
export function extensionAllowed(params: ExtensionAllowedParams): boolean {
  const { kind, ext, extensions } = params
  const normalized = normalizeExt(ext)

  if (importKindFromNormalized(normalized) === kind) {
    return true
  }

  const allowed = extensions?.[kind]

  return isNil(allowed) || isEmpty(allowed) || allowed.includes(normalized)
}

/**
 * Splits files into accepted ones and a skip count for a toast.
 */
interface AcceptFilesParams<T> {
  files: T[]
  kinds: readonly MediaKind[]
  extensions?: KindExtensions
}

interface AcceptedFiles<T> {
  accepted: T[]
  skipped: number
}

export function acceptFiles<T extends FileInfo>(params: AcceptFilesParams<T>): AcceptedFiles<T> {
  const { files, kinds, extensions } = params

  const accepted = files.filter((file) => {
    const kind = kindFromFile(file)

    if (isNil(kind) || !kinds.includes(kind)) {
      return false
    }

    return extensionAllowed({ kind, ext: extensionOf(file), extensions })
  })

  return { accepted, skipped: files.length - accepted.length }
}

export function mimeFromExt(ext: string): string | null {
  return MIME_TYPES[normalizeExt(ext)] ?? null
}

export function acceptForKinds(kinds: readonly MediaKind[], extensions?: KindExtensions): string {
  return extensionsForKinds(kinds, extensions)
    .map((ext) => {
      return `.${ext}`
    })
    .join(',')
}

/**
 * Dialog extensions for the kinds, without dots.
 */
export function extensionsForKinds(
  kinds: readonly MediaKind[],
  extensions?: KindExtensions,
): string[] {
  return kinds.flatMap((kind) => {
    const custom = extensions?.[kind]
    const isList = !isNil(custom) && !isEmpty(custom)

    const list = isList ? custom : EXTENSIONS[kind]
    const imports = IMPORT_EXTENSIONS[kind] ?? []

    return [...list, ...imports].map(normalizeExt)
  })
}

/**
 * Name extension, else one derived from the MIME type.
 */
function extensionOf(file: FileInfo): string {
  const dot = file.name.lastIndexOf('.')

  if (dot >= 0) {
    return file.name.slice(dot + 1)
  }

  return (
    Object.entries(MIME_TYPES).find(([, mime]) => {
      return mime === file.type
    })?.[0] ?? ''
  )
}

export function extWithDot(name: string): string {
  const dot = name.lastIndexOf('.')

  if (dot < 0) {
    return ''
  }

  return name.slice(dot).toLowerCase()
}

const ALPHA_IMAGE_EXTENSIONS: readonly string[] = ['.png', '.webp']

/**
 * True for an image file that can carry an alpha channel.
 * Stored versions use their own `hasAlpha` and never need this guess.
 */
export function canCarryAlpha(name: string): boolean {
  return kindFromName(name) === 'image' && ALPHA_IMAGE_EXTENSIONS.includes(extWithDot(name))
}
