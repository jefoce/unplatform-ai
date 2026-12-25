import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { isRecordSource } from '@/core/schemas/tool-record'
import type { SmoothMotionRequest } from '@/core/tools/smooth-motion'
import { smoothModeOptions, smoothModeRules } from '@/core/tools/smooth-motion-rules'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { SmoothMotionToolInputSchema } from '@/core/tools/tool-inputs'
import type { ToolOutput } from '@/core/tools/tool-output'

import { HttpError } from '../../errors'
import { removeTempDir } from '../../fs/temp-dir'
import { STORAGE_TMP_DIR } from '../../paths'
import { loadTool } from '../../repos/tools'
import { setProgress, toolRunId } from '../common'
import { readFreeMemory } from '../onnx/memory-probe'
import { copyRunTempFile } from '../tool-run-outputs'
import { countFrames } from '../video/count-frames'
import { assertFrameLimit, probeVideo, videoContainerFor } from '../video/frames'
import { toolMemoryBudgetBytes } from '../video/memory-budget'
import { resolveSource, type SourceVideo } from '../video/source'
import { isSmoothMotionMockMode, mockRifeEngine } from './mock'
import { resolveRifeModelPath } from './models'
import { createRifeEngine, type RifeEngine } from './session'
import type { SmoothProgress } from './smooth-frames'
import { runRawSmoothMotion } from './stream'

interface RunSmoothMotionParams {
  request: SmoothMotionRequest
  source: SourceVideo
  tempId: string
  signal: AbortSignal
  onProgress?: (progress: SmoothProgress) => void
}

async function engineFor(): Promise<RifeEngine> {
  if (isSmoothMotionMockMode()) {
    return mockRifeEngine
  }

  return createRifeEngine({ modelPath: await resolveRifeModelPath() })
}

/**
 * Runs one Smooth motion mode and appends the video as a new version.
 */
async function runSmoothMotion(params: RunSmoothMotionParams): Promise<ToolOutput> {
  const { request, source, tempId, signal, onProgress } = params

  const info = await probeVideo(source.file)

  const option = smoothModeOptions(info.fps).find((candidate) => {
    return candidate.mode === request.mode
  })

  if (isNil(option)) {
    throw new HttpError(400, 'Unknown Smooth motion mode')
  }

  if (!option.enabled) {
    throw new HttpError(409, option.reason ?? 'Smooth motion is unavailable')
  }

  const rules = smoothModeRules(request.mode)
  const engine = await engineFor()
  const outputDuration = rules.isSlow ? info.durationSec * 2 : info.durationSec
  const totalFrames = await countFrames(source.file, info)

  assertFrameLimit(totalFrames)

  const id = `smooth-motion-${randomUUID()}`
  const tempDir = path.join(STORAGE_TMP_DIR, id)
  const spillDir = path.join(tempDir, 'spill')
  const budgetBytes = toolMemoryBudgetBytes(await readFreeMemory())
  const container = videoContainerFor(source.file)
  const tempOut = path.join(tempDir, `output.${container}`)

  await fs.mkdir(tempDir, { recursive: true })

  try {
    await runRawSmoothMotion({
      sourcePath: source.file,
      outPath: tempOut,
      width: info.width,
      height: info.height,
      fps: option.outputFps,
      audioCodec: info.audioCodec,
      color: info.color,
      shouldKeepAudio: rules.isAudioKept,
      mode: request.mode,
      engine,
      totalFrames,
      budgetBytes,
      spillDir,
      signal,
      onProgress,
    })

    const file = await copyRunTempFile({ recordId: tempId, source: tempOut })

    return {
      file,
      kind: 'video',
      width: info.width,
      height: info.height,
      durationSec: outputDuration,
      hasAlpha: false,
      label: TOOL_CATALOG.smooth_motion.label,
    }
  } finally {
    await removeTempDir(tempDir)
  }
}

export interface RunSmoothMotionToolParams {
  id: string
  signal: AbortSignal
}

/**
 * Smooth motion runner for the tool queue.
 */
export async function runSmoothMotionTool(
  params: RunSmoothMotionToolParams,
): Promise<ToolOutput[]> {
  const { id, signal } = params
  const record = await loadTool(id)

  if (isNil(record)) {
    throw new HttpError(404, 'Tool not found')
  }

  if (isRecordSource(record.source) && record.source.recordKind !== 'video') {
    throw new HttpError(400, 'Smooth motion works on videos only')
  }

  const inputs = SmoothMotionToolInputSchema.parse(record.inputs)

  const source = await resolveSource({
    source: record.source,
    fromVersionId: record.fromVersionId ?? null,
  })

  const output = await runSmoothMotion({
    request: { mode: inputs.mode },
    source,
    tempId: toolRunId(record),
    signal,
    onProgress: ({ done, total }) => {
      void setProgress({ id, progress: Math.round((done / Math.max(total, 1)) * 100) })
    },
  })

  return [output]
}
