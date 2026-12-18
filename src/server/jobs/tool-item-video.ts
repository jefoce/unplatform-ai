import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import type { EditVersion } from '@/core/schemas/edit-stack'
import {
  type GenerationRecord,
  GENERATOR_TABS,
  type GeneratorTab,
} from '@/core/schemas/generation-record'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { toolItemPreset } from '@/core/tools/tool-item-preset'

import { copyAtomic } from '../fs/export-files'
import { VIDEOS_DIR } from '../paths'
import { getGeneration, saveGeneration } from '../repos/generations'
import {
  type BuildItemParams,
  type NewItem,
  resultAbsolutePath,
  saveStack,
  toolItemMeta,
  versionPair,
  ZERO_GENERATION_COST,
} from './tool-item-build'
import { toolOutputRef } from './tool-output-files'

interface UploadGenerationParams {
  record: ToolRecord
  upload: UploadItem | undefined
  result: EditVersion
}

/**
 * Tab the run started from, carried on the tool origin.
 */
function originTab(record: ToolRecord): GeneratorTab | null {
  const tab = record.origin?.options?.tab

  if (isOneOf(GENERATOR_TABS, tab)) {
    return tab
  }

  return null
}

export function uploadGeneration(params: UploadGenerationParams): GenerationRecord {
  const { record, upload, result } = params

  if (isNil(upload)) {
    throw new Error('An upload source is required for a new item')
  }

  const now = new Date().toISOString()
  const tab = originTab(record) ?? 'frames'
  const preset = toolItemPreset(record)
  let startFrame: string | null = null
  let references: string[] = []

  if (tab === 'frames') {
    startFrame = upload.id
  }

  if (tab === 'references') {
    references = [upload.id]
  }

  return {
    id: record.id,
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    provider: 'openrouter',
    input: {
      presetId: preset.id,
      tab,
      prompt: '',
      audio: false,
      duration: result.durationSec ?? upload.durationSec ?? 0,
      aspectRatio: `${result.width}:${result.height}`,
      resolution: '',
      quality: null,
      frames: { start: startFrame, end: null },
      references,
      seed: null,
    },
    preset,
    inputsSnapshot: {},
    seedUsed: null,
    favorite: false,
    cost: ZERO_GENERATION_COST,
  }
}

export async function buildGeneration(params: BuildItemParams): Promise<NewItem> {
  const { record, versions } = params
  const { sourceRecordId, result, upload } = versions
  let source: GenerationRecord | null = null

  if (!isNil(sourceRecordId)) {
    source = await getGeneration(sourceRecordId)
  }

  const absolutePath = await resultAbsolutePath(versions)
  const ext = path.extname(absolutePath)
  // The tool record id makes a recheck after a crash overwrite the same card.
  const recordId = record.id
  const now = new Date().toISOString()
  const video = `${recordId}${ext}`
  const target = path.join(VIDEOS_DIR, video)

  await fs.mkdir(VIDEOS_DIR, { recursive: true })
  await copyAtomic(absolutePath, target)

  const stats = await fs.stat(target)
  const [v1, v2] = await versionPair({ record, versions, recordId })
  const base = source ?? uploadGeneration({ record, upload, result })

  const generation: GenerationRecord = {
    ...base,
    id: recordId,
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    origin: record.origin,
    tool: toolItemMeta({ record, source, upload, sourceVersionNumber: versions.parentNumber }),
    input: { ...base.input, tab: originTab(record) ?? base.input.tab },
    cost: ZERO_GENERATION_COST,
    progress: { percent: 100, queuePosition: null, waitingOn: null },
    submit: undefined,
    job: undefined,
    download: undefined,
    downloadFailed: undefined,
    error: undefined,
    errorStatus: undefined,
    edits: undefined,
    seedUsed: base.seedUsed,
    favorite: false,
    output: {
      video,
      width: result.width,
      height: result.height,
      durationSec: result.durationSec,
      bytes: stats.size,
      hasAlpha: result.hasAlpha,
    },
  }

  await saveGeneration(generation)
  await saveStack({ recordId, root: v1 ?? null, version: v2 })

  return {
    recordId,
    output: {
      index: 0,
      kind: 'video',
      file: toolOutputRef(target),
      role: 'primary',
      width: result.width,
      height: result.height,
      durationSec: result.durationSec,
    },
  }
}
