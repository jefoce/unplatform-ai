import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isEmpty } from 'lodash-es'

import type { EditorExportBody } from '@/core/editor/api'
import { exportProject } from '@/core/editor/export-settings'
import { projectDurationSec } from '@/core/editor/timeline-math'
import type { EditorProject } from '@/core/editor/types'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { RecordSource } from '@/core/schemas/record-source'

import { HttpError } from '../errors'
import { renameOrKeepExisting } from '../fs/atomic-file'
import { removeOwnedFile } from '../fs/json-file'
import { ZERO_GENERATION_COST } from '../jobs/tool-item-build'
import { VIDEOS_DIR } from '../paths'
import { saveGeneration } from '../repos/generations'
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

  const plan = await prepareRender({ project, titles: body.titles, settings, outPath, dir })

  await assertFfmpegCan({ filters: plan.filters, format: settings.format })
  await runExport({ args: plan.args, durationSec: projectDurationSec(project), signal, onProgress })

  return outPath
}

const EXPORT_ID = 'editor-export'
const EXPORT_TITLE = 'Editor export'

/** Made on this computer, so History shows no provider and no price. */
const LOCAL_SOURCE: RecordSource = {
  kind: 'unknown',
  instanceId: 'local',
  badge: null,
  presetTitle: EXPORT_TITLE,
  workflowName: null,
  endpointLabel: null,
  local: true,
}

interface FinishedExport {
  file: string
  hasSound: boolean

  /** The project as it was rendered, in the size of the file. */
  project: EditorProject
}

/**
 * Moves a finished MP4 into History as a normal video item. The file and its record
 * appear together or not at all.
 */
export async function saveExportToHistory(finished: FinishedExport): Promise<string> {
  const { project, hasSound, file } = finished
  const recordId = randomUUID()
  const video = `${recordId}.mp4`
  const target = path.join(VIDEOS_DIR, video)
  const { size: bytes } = await fs.stat(file)
  const now = new Date().toISOString()
  const durationSec = projectDurationSec(project)

  await fs.mkdir(VIDEOS_DIR, { recursive: true })
  await renameOrKeepExisting(file, target)

  const record: GenerationRecord = {
    id: recordId,
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    provider: 'openrouter',
    source: LOCAL_SOURCE,
    input: {
      presetId: EXPORT_ID,
      tab: 'references',
      prompt: project.name,
      audio: hasSound,
      duration: durationSec,
      aspectRatio: `${project.size.width}:${project.size.height}`,
      resolution: '',
      quality: null,
      frames: { start: null, end: null },
      references: [],
      seed: null,
    },
    preset: { id: EXPORT_ID, title: EXPORT_TITLE, slug: '' },
    inputsSnapshot: {},
    seedUsed: null,
    favorite: false,
    cost: ZERO_GENERATION_COST,
    output: { video, ...project.size, durationSec, bytes },
  }

  try {
    await saveGeneration(record)
  } catch (error) {
    // Without its record nobody would ever find this file.
    await removeOwnedFile(target)

    throw error
  }

  return recordId
}
