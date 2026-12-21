'use client'

import { isNil } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import { editCoverRef } from '@/core/edits/edit-stack-types'
import type { RecordKind } from '@/core/feed/grid-item'
import { isOneOf } from '@/core/guards'
import { GENERATOR_TABS, type GeneratorTab } from '@/core/schemas/generation-record'
import { isRecordSource } from '@/core/schemas/tool-record'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import { isVideoToolRole, type ToolRole } from '@/core/tools/tool-types'
import { thumbUrl, uploadThumbUrl } from '@/lib/api/media-urls'

import { runMeta } from './tool-run'
import { allToolRunViews } from './tool-run-status'
import type { ToolRunSourcePreview, ToolRunView } from './tool-run-types'

export interface ToolPlaceholderRun {
  view: ToolRunView
  kind: ToolKind
  role: ToolRole
  inputs: ToolInputs
  recordKind: RecordKind
  uploadId: string | null
  recordId: string | null
  sourceThumbSrc: string
  sourceLabel: string
  tab: GeneratorTab
  body: ToolCreateBody
}

interface SourcePreviewParams {
  body: ToolCreateBody
  recordId: string
}

function recordPreview(params: SourcePreviewParams): ToolRunSourcePreview {
  const { body, recordId } = params
  const versionId = body.fromVersionId

  if (isNil(versionId)) {
    return { thumbSrc: '', label: 'from history' }
  }

  return {
    thumbSrc: thumbUrl({ ref: editCoverRef({ recordId, versionId }), w: 640 }),
    label: 'from history',
  }
}

function recordKindOf(body: ToolCreateBody): RecordKind {
  if (
    isRecordSource(body.source) &&
    (body.source.recordKind === 'video' || body.source.recordKind === 'image')
  ) {
    return body.source.recordKind
  }

  if (isVideoToolRole(body.role)) {
    return 'video'
  }

  return 'image'
}

function tabOf(options: Record<string, string | number> | undefined): GeneratorTab {
  const tab = options?.tab

  if (isOneOf(GENERATOR_TABS, tab)) {
    return tab
  }

  return 'frames'
}

/**
 * New-item runs that have no record yet.
 */
export function toolPlaceholderRuns(): ToolPlaceholderRun[] {
  const runs: ToolPlaceholderRun[] = []

  for (const view of allToolRunViews()) {
    const meta = runMeta.get(view.id)

    if (isNil(meta)) {
      continue
    }

    const { body } = meta

    if (body.destination !== 'new-item') {
      continue
    }

    if (isRecordSource(body.source)) {
      const recordId = body.source.recordId
      const preview = meta.sourcePreview ?? recordPreview({ body, recordId })

      runs.push({
        view,
        kind: meta.kind,
        role: body.role,
        inputs: body.inputs,
        recordKind: recordKindOf(body),
        uploadId: null,
        recordId,
        sourceThumbSrc: preview.thumbSrc,
        sourceLabel: preview.label,
        tab: tabOf(body.origin?.options),
        body,
      })

      continue
    }

    runs.push({
      view,
      kind: meta.kind,
      role: body.role,
      inputs: body.inputs,
      recordKind: recordKindOf(body),
      uploadId: body.source.uploadId,
      recordId: null,
      sourceThumbSrc: uploadThumbUrl(body.source.uploadId, 640),
      sourceLabel: 'from upload',
      tab: tabOf(body.origin?.options),
      body,
    })
  }

  return runs
}

/**
 * Membership and outcome key for visible placeholders.
 * Progress renders inside the placeholder card, so it does not change this key.
 */
export function placeholderRunsKey(): string {
  return toolPlaceholderRuns()
    .map((run) => {
      return [
        run.view.id,
        run.view.outcome ?? '',
        String(run.view.isCancelled),
        String(run.view.isInterrupted),
      ].join(':')
    })
    .join('|')
}
