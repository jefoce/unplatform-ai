'use client'

import { isNil } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import { isOneOf } from '@/core/guards'
import { GENERATOR_TABS, type GeneratorTab } from '@/core/schemas/generation-record'
import { isRecordSource } from '@/core/schemas/tool-record'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import type { ToolRole } from '@/core/tools/tool-types'

import { runMeta } from './tool-run'
import { allToolRunViews } from './tool-run-status'
import type { ToolRunView } from './tool-run-types'

export interface ToolPlaceholderRun {
  view: ToolRunView
  kind: ToolKind
  role: ToolRole
  inputs: ToolInputs
  uploadId: string
  tab: GeneratorTab
  body: ToolCreateBody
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

    if (body.destination !== 'new-item' || isRecordSource(body.source)) {
      continue
    }

    runs.push({
      view,
      kind: meta.kind,
      role: body.role,
      inputs: body.inputs,
      uploadId: body.source.uploadId,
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
