import 'server-only'

import fs from 'node:fs/promises'

import {
  buildExportPlan,
  type ExportPlan,
  type ExportSource,
  type FrameSpan,
} from '@/core/editor/export-plan'
import type { ExportSettings } from '@/core/editor/export-settings'
import type { TitleList } from '@/core/editor/title-lists'
import type { EditorProject } from '@/core/editor/types'

import { exportCubes, exportSources } from './export-inputs'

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
  changeSources?: (sources: Record<string, ExportSource>) => Promise<void>
}

/** Everything ffmpeg reads for one render, written to its folder. Preview and export share it. */
export async function prepareRender(params: PrepareRenderParams): Promise<ExportPlan> {
  const { titles, changeSources, ...rest } = params
  const files = { project: rest.project, titles, dir: rest.dir }
  const sources = await exportSources(files)

  await changeSources?.(sources)

  const plan = buildExportPlan({ ...rest, sources, cubes: await exportCubes(files) })

  for (const { path: file, text } of plan.files) {
    await fs.writeFile(file, text, { mode: 0o600 })
  }

  return plan
}
