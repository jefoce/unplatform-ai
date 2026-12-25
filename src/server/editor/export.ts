import 'server-only'

import path from 'node:path'

import { isEmpty } from 'lodash-es'

import type { EditorExportBody } from '@/core/editor/api'
import { exportProject } from '@/core/editor/export-settings'
import { projectDurationSec } from '@/core/editor/timeline-math'
import type { EditorProject } from '@/core/editor/types'

import { HttpError } from '../errors'
import { runExport } from './export-run'
import { assertFfmpegCan } from './ffmpeg-abilities'
import { prepareRender } from './prepare-render'
import { missingRefs } from './projects'

export async function assertExportable(project: EditorProject): Promise<void> {
  if (isEmpty(project.clips)) {
    throw new HttpError(400, 'The timeline is empty')
  }

  const missing = await missingRefs(project)

  if (!isEmpty(missing)) {
    throw new HttpError(409, `Missing files: ${missing.length}`)
  }
}

/** Part of the progress bar for clips with film or lens effects. They take most of the time. */
const GRADE_SHARE = 0.7

interface RenderProjectParams {
  body: EditorExportBody
  dir: string
  signal: AbortSignal
  onProgress: (percent: number) => void
}

/** Renders a project to one file inside `dir` and returns its path. */
export async function renderProject(params: RenderProjectParams): Promise<string> {
  const { body, dir, signal, onProgress } = params
  const { settings } = body
  const project = exportProject(body.project, settings)
  const outPath = path.join(dir, `export.${settings.format}`)

  let gradedShare = 0

  const plan = await prepareRender({
    project,
    titles: body.titles,
    settings,
    outPath,
    dir,
    signal,
    onGraded: (share) => {
      gradedShare = GRADE_SHARE
      onProgress(share * GRADE_SHARE * 100)
    },
  })

  const handleProgress = (percent: number): void => {
    onProgress(gradedShare * 100 + percent * (1 - gradedShare))
  }

  await assertFfmpegCan({ filters: plan.filters, format: settings.format })

  await runExport({
    args: plan.args,
    durationSec: projectDurationSec(project),
    signal,
    onProgress: handleProgress,
  })

  return outPath
}
