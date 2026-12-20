import { isNil } from 'lodash-es'
import { z } from 'zod'

export const CLIPBOARD_KINDS = ['image', 'video'] as const

export type ClipboardKind = (typeof CLIPBOARD_KINDS)[number]

export const CLIPBOARD_OSES = ['macos', 'windows', 'linux', 'other'] as const

export type ClipboardOs = (typeof CLIPBOARD_OSES)[number]

export const CLIPBOARD_SURFACES = ['browser', 'desktop'] as const

export type ClipboardSurface = (typeof CLIPBOARD_SURFACES)[number]

export interface ClipboardSupport {
  surface: ClipboardSurface
  os: ClipboardOs
  canCopyImage: boolean
  canCopyFile: boolean
}

export interface ClipboardMenuItem {
  label: string
  shortcut: string
}

export interface ClipboardMenuItemParams {
  kind: ClipboardKind
  isCompleted: boolean
  support: ClipboardSupport
}

export interface ClipboardPrepareBody {
  kind: ClipboardKind
  recordId: string
  outputId: string | null
  versionId: string | null
  hasFileReference: boolean
}

export const ClipboardPreparedSchema = z.object({
  kind: z.enum(CLIPBOARD_KINDS),
  name: z.string().min(1),
  filePath: z.string().min(1).nullable(),
  pngPath: z.string().min(1).nullable(),
  pngUrl: z.string().min(1).nullable(),
})

export type ClipboardPrepared = z.infer<typeof ClipboardPreparedSchema>

export const ClipboardPrepareBodySchema = z.object({
  kind: z.enum(CLIPBOARD_KINDS),
  recordId: z.uuid(),
  outputId: z.uuid().nullable(),
  versionId: z.uuid().nullable(),
  hasFileReference: z.boolean(),
})

export interface DesktopClipboardPayload {
  surface: 'desktop'
  kind: ClipboardKind
  files: string[]
  pngPath: string | null
}

export interface BrowserClipboardPayload {
  surface: 'browser'
  kind: 'image'
  pngUrl: string
}

export type ClipboardPayload = DesktopClipboardPayload | BrowserClipboardPayload

export interface BuildClipboardPayloadParams {
  prepared: ClipboardPrepared
  support: ClipboardSupport
}

export function clipboardShortcut(os: ClipboardOs): string {
  if (os === 'macos') {
    return 'Cmd+C'
  }

  return 'Ctrl+C'
}

/**
 * Copy entry for a record menu, or null when the platform or record cannot copy.
 */
export function clipboardMenuItem(params: ClipboardMenuItemParams): ClipboardMenuItem | null {
  const { kind, isCompleted, support } = params

  if (!isCompleted || !support.canCopyImage) {
    return null
  }

  if (kind === 'video' && !support.canCopyFile) {
    return null
  }

  const isLinuxFallback =
    support.surface === 'desktop' && support.os === 'linux' && !support.canCopyFile

  if (kind === 'image' && isLinuxFallback) {
    return { label: 'Copy image', shortcut: clipboardShortcut(support.os) }
  }

  return { label: 'Copy', shortcut: clipboardShortcut(support.os) }
}

export function clipboardSuccessMessage(kind: ClipboardKind): string {
  if (kind === 'video') {
    return 'Copied file'
  }

  return 'Copied'
}

function buildVideoPayload(params: BuildClipboardPayloadParams): DesktopClipboardPayload | null {
  const { prepared, support } = params

  if (support.surface === 'browser' || !support.canCopyFile || isNil(prepared.filePath)) {
    return null
  }

  return {
    surface: 'desktop',
    kind: 'video',
    files: [prepared.filePath],
    pngPath: null,
  }
}

function buildImagePayload(params: BuildClipboardPayloadParams): ClipboardPayload | null {
  const { prepared, support } = params

  if (support.surface === 'browser') {
    if (isNil(prepared.pngUrl)) {
      return null
    }

    return { surface: 'browser', kind: 'image', pngUrl: prepared.pngUrl }
  }

  if (isNil(prepared.pngPath)) {
    return null
  }

  const files: string[] = []

  if (support.canCopyFile) {
    if (isNil(prepared.filePath)) {
      return null
    }

    files.push(prepared.filePath)
  }

  return {
    surface: 'desktop',
    kind: 'image',
    files,
    pngPath: prepared.pngPath,
  }
}

/**
 * Clipboard write payload for one prepared copy on the given platform.
 */
export function buildClipboardPayload(
  params: BuildClipboardPayloadParams,
): ClipboardPayload | null {
  if (!params.support.canCopyImage) {
    return null
  }

  if (params.prepared.kind === 'video') {
    return buildVideoPayload(params)
  }

  return buildImagePayload(params)
}
