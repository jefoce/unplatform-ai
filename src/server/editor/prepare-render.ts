import 'server-only'

import fs from 'node:fs/promises'

import {
  buildExportPlan,
  type ExportPlan,
  type ExportSource,
  type FrameSpan,
} from '@/core/editor/export-plan'
import type { ExportSettings } from '@/core/editor/export-settings'
import { renderedProject } from '@/core/editor/rendered-project'
import type { TitleList } from '@/core/editor/title-lists'
import type { EditorProject } from '@/core/editor/types'

import { exportCubes, exportGrades, exportMasks, exportSources } from './export-inputs'

interface PrepareRenderParams {
  project: EditorProject
  titles: TitleList[]
  settings: ExportSettings
  outPath: string

  /** Folder of this render. Its owner removes it. */
  dir: string
  span?: FrameSpan
  pictureArgs?: readonly string[]

  /** Swaps sources before the plan is made, for example for small copies. */
  changeSources?: (sources: Record<string, ExportSource>, project: EditorProject) => Promise<void>
}

/** Everything ffmpeg reads for one render, written to its folder. Preview and export share it. */
export async function prepareRender(params: PrepareRenderParams): Promise<ExportPlan> {
  const { titles, changeSources, ...rest } = params
  const project = renderedProject(rest.project)
  const files = { project, titles, dir: rest.dir }
  const sources = await exportSources(files)

  await changeSources?.(sources, project)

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
