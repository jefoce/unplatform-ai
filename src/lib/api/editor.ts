import { z } from 'zod'

import {
  type EditorExportBody,
  type EditorExportJob,
  EditorExportJobSchema,
  type EditorPreviewBody,
  type EditorProjectSummary,
  type EditorProjectView,
  type EditorSourceInfo,
  type ExportTargetBody,
  ExportTargetReplySchema,
  SoundPartSchema,
  type SourceQuery,
  type SourceUses,
  SourceUsesSchema,
  type SplitBody,
  SpokenWordSchema,
} from '@/core/editor/api'
import type { SpokenWord } from '@/core/editor/captions'
import type { SoundAnalysis } from '@/core/editor/sound-analysis'
import type { SoundPart } from '@/core/editor/split-edits'
import { TitlePictureReplySchema } from '@/core/editor/title-lists'
import type { EditorProject } from '@/core/editor/types'
import { apiDelete, apiPost, apiRequest, fetcher } from '@/lib/fetcher'

import { type ProgressRequest, readProgressJob } from './progress-job'
import { withQuery } from './query'

export const EDITOR_PROJECTS_KEY = '/api/editor/projects'

function encodeRef(ref: string): string {
  return ref.split('/').map(encodeURIComponent).join('/')
}

function projectUrl(id: string): string {
  return `${EDITOR_PROJECTS_KEY}/${encodeURIComponent(id)}`
}

/** Preview file of a source: small video or filmstrip. */
export function editorMediaUrl(kind: 'video' | 'video-hq' | 'strip', ref: string): string {
  return `/api/editor/media/${kind}/${encodeRef(ref)}`
}

/** Sound of a source as plain samples, already stretched to a speed. */
export function editorSoundUrl(ref: string, speed: number): string {
  return withQuery(`/api/editor/media/sound/${encodeRef(ref)}`, { speed: String(speed) })
}

/** SWR key of one source. */
export function editorSourceKey(ref: string): string {
  return `/api/editor/sources/${encodeRef(ref)}`
}

export function fetchEditorSource(ref: string): Promise<EditorSourceInfo> {
  return fetcher<EditorSourceInfo>(editorSourceKey(ref))
}

/** Beats and pauses of a source. The first call listens to the whole file. */
export function fetchSoundAnalysis(ref: string): Promise<SoundAnalysis> {
  return fetcher<SoundAnalysis>(`/api/editor/sound-map/${encodeRef(ref)}`)
}

/** Spoken words of a source. */
export async function fetchSpokenWords(
  ref: string,
  request: ProgressRequest,
): Promise<SpokenWord[]> {
  const { signal } = request
  const response = await fetch(`/api/editor/speech/${encodeRef(ref)}`, { method: 'POST', signal })

  return z.array(SpokenWordSchema).parse(await readProgressJob(response, request))
}

interface SplitRequest extends ProgressRequest {
  body: SplitBody
}

/** Splits a part of a source. Every part becomes an upload. */
export async function fetchSoundParts(ref: string, request: SplitRequest): Promise<SoundPart[]> {
  const { signal, body } = request

  const response = await fetch(`/api/editor/split-sound/${encodeRef(ref)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })

  return z.array(SoundPartSchema).parse(await readProgressJob(response, request))
}

export function fetchEditorProjects(): Promise<EditorProjectSummary[]> {
  return fetcher<EditorProjectSummary[]>(EDITOR_PROJECTS_KEY)
}

export function fetchEditorProject(id: string): Promise<EditorProjectView> {
  return fetcher<EditorProjectView>(projectUrl(id))
}

/** The timeline projects that lose a clip when these items go. */
export async function fetchTimelineUses(query: SourceQuery): Promise<SourceUses> {
  return SourceUsesSchema.parse(await apiPost<unknown>('/api/editor/uses', query))
}

export function saveEditorProject(project: EditorProject): Promise<EditorProject> {
  return apiRequest<EditorProject>(projectUrl(project.id), {
    method: 'PUT',
    body: JSON.stringify(project),
  })
}

export function deleteEditorProject(id: string): Promise<void> {
  return apiDelete<void>(projectUrl(id))
}

/** Exports the project in the body, which may be newer or older than the saved one. */
export function startEditorExport(body: EditorExportBody): Promise<EditorExportJob> {
  return apiPost<EditorExportJob>(`${projectUrl(body.project.id)}/export`, body)
}

/** Uploads one drawn title. Its name goes into an export or a preview request. */
export async function uploadTitlePicture(png: Blob, signal: AbortSignal): Promise<string> {
  const reply = await apiRequest<unknown>('/api/editor/title-pictures', {
    method: 'POST',
    headers: { 'content-type': 'image/png' },
    body: png,
    signal,
  })

  return TitlePictureReplySchema.parse(reply).name
}

function exportUrl(jobId: string): string {
  return `/api/editor/exports/${encodeURIComponent(jobId)}`
}

/** Renders a few seconds of the open project. */
export async function fetchPreviewPiece(
  body: EditorPreviewBody,
  signal: AbortSignal,
): Promise<Blob> {
  const response = await fetch('/api/editor/preview', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })

  if (!response.ok) {
    throw new Error('Could not prepare the preview')
  }

  return response.blob()
}

export async function fetchEditorExport(jobId: string): Promise<EditorExportJob> {
  return EditorExportJobSchema.parse(await fetcher<unknown>(exportUrl(jobId)))
}

export function cancelEditorExport(jobId: string): Promise<EditorExportJob> {
  return apiDelete<EditorExportJob>(exportUrl(jobId))
}

/** Second try for a finished export, at a place from a save dialog. */
export function saveEditorExport(jobId: string, path: string): Promise<EditorExportJob> {
  return apiPost<EditorExportJob>(`${exportUrl(jobId)}/save`, { path })
}

/** Lets the server open the save dialog of the system. Null when it was cancelled. */
export async function chooseEditorExportTarget(target: ExportTargetBody): Promise<string | null> {
  const reply = await apiPost<unknown>('/api/editor/export-target', target)

  return ExportTargetReplySchema.parse(reply).path
}

export function editorExportFileUrl(jobId: string): string {
  return `${exportUrl(jobId)}/file`
}
