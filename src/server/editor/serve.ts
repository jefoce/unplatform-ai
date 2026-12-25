import 'server-only'

import { streamFile } from '../fs/range-response'
import { exportFile } from './export-jobs'
import { editorMediaFile, type EditorMediaKind, editorSoundFile } from './proxies'

/** Cached files change their name with their source, but the address stays the same. */
const CACHE_CONTROL = 'private, max-age=0, must-revalidate'

interface ServeMediaParams {
  request: Request
  kind: EditorMediaKind
  ref: string
}

export async function serveEditorMedia(params: ServeMediaParams): Promise<Response> {
  const { request, kind, ref } = params
  const absPath = await editorMediaFile(kind, ref)

  return streamFile({ absPath, request, opts: { cacheControl: CACHE_CONTROL } })
}

interface ServeSoundParams {
  request: Request
  ref: string
  speed: number
}

export async function serveEditorSound(params: ServeSoundParams): Promise<Response> {
  const { request, ref, speed } = params
  const absPath = await editorSoundFile(ref, speed)

  return streamFile({ absPath, request, opts: { cacheControl: CACHE_CONTROL } })
}

export function serveExportFile(request: Request, jobId: string): Promise<Response> {
  const { file, name } = exportFile(jobId)

  return streamFile({ absPath: file, request, opts: { downloadName: name } })
}
