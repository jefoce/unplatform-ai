import 'server-only'

import fs from 'node:fs/promises'

import { isNil } from 'lodash-es'

import {
  buildExportPlan,
  type ExportPlan,
  type ExportSource,
  type FrameSpan,
} from '@/core/editor/export-plan'
import {
  type ExportSettings,
  hasExportPicture,
  hasExportSound,
} from '@/core/editor/export-settings'
import { renderedProject } from '@/core/editor/rendered-project'
import type { TitleList } from '@/core/editor/title-lists'
import type { EditorProject } from '@/core/editor/types'

import { exportCubes, exportGrades, exportMasks, exportSources } from './export-inputs'
import { gradeSources } from './graded-sources'

interface PrepareRenderParams {
  project: EditorProject
  titles: TitleList[]
  settings: ExportSettings
  outPath: string

  /** Folder of this render. Its owner removes it. */
  dir: string
  span?: FrameSpan
  signal: AbortSignal

  /** Share of the clips that went through the Grade engine, 0 to 1. Not called without any. */
  onGraded?: (share: number) => void
  pictureArgs?: readonly string[]

  /** Swaps sources before the plan is made, for example for small copies. */
  changeSources?: (sources: Record<string, ExportSource>, project: EditorProject) => Promise<void>
}

/** Everything ffmpeg reads for one render, written to its folder. Preview and export share it. */
export async function prepareRender(params: PrepareRenderParams): Promise<ExportPlan> {
  const { titles, changeSources, signal, onGraded, ...rest } = params
  const drawn = renderedProject(rest.project)
  const sources = await exportSources({ project: drawn, titles, dir: rest.dir })

  await changeSources?.(sources, drawn)

  let project = drawn

  if (hasExportPicture(rest.settings)) {
    project = await gradeSources({
      project: drawn,
      sources,
      dir: rest.dir,
      span: rest.span,
      hasSound: hasExportSound(rest.settings) && isNil(rest.pictureArgs),
      signal,
      onProgress: onGraded,
    })
  }

  const files = { project, titles, dir: rest.dir }

  const plan = buildExportPlan({
    ...rest,
    project,
    sources,
    cubes: await exportCubes(files),
    grades: await exportGrades(files),
    masks: await exportMasks({ project, sources, dir: rest.dir }),
  })

  for (const { path: file, text } of plan.files) {
    await fs.writeFile(file, text, { mode: 0o600 })
  }

  return plan
}
