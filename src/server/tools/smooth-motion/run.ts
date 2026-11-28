import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { isRecordSource, type ToolRecordSource } from '@/core/schemas/tool-record'
import type { SmoothMotionRequest } from '@/core/tools/smooth-motion'
import { smoothModeOptions, smoothModeRules } from '@/core/tools/smooth-motion-rules'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { SmoothMotionToolInputSchema } from '@/core/tools/tool-inputs'
import type { ToolOutput } from '@/core/tools/tool-output'

import { HttpError } from '../../errors'
import { copyRunTempFile } from '../../jobs/tool-run-outputs'
import { STORAGE_TMP_DIR } from '../../paths'
import { loadTool } from '../../repos/tools'
import { recordSourceId } from '../common'
import {
  encodeFrames,
  extractFrames,
  probeVideo,
  removeTempDir,
  videoContainerFor,
} from '../video/frames'
import { resolveSource } from '../video/source'
import { isSmoothMotionMockMode, mockRifeEngine } from './mock'
import { resolveRifeModelPath } from './models'
import { createRifeEngine, type RifeEngine } from './session'
import { smoothFrames } from './smooth-frames'

interface RunSmoothMotionParams {
  request: SmoothMotionRequest
  signal: AbortSignal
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
  const { request, signal } = params
  const record: ToolRecordSource = { recordKind: 'video', recordId: request.recordId }

  const source = await resolveSource({
    source: record,
    fromVersionId: request.fromVersionId ?? null,
  })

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

  const id = `smooth-motion-${randomUUID()}`
  const tempDir = path.join(STORAGE_TMP_DIR, id)
  const inputDir = path.join(tempDir, 'in')
  const outputDir = path.join(tempDir, 'out')

  await fs.mkdir(outputDir, { recursive: true })

  try {
    const frames = await extractFrames({ sourcePath: source.file, outDir: inputDir, signal })

    await smoothFrames({
      frames,
      outDir: outputDir,
      mode: request.mode,
      engine,
      signal,
    })

    const container = videoContainerFor(source.file)
    const tempOut = path.join(tempDir, `output.${container}`)

    await encodeFrames({
      framesDir: outputDir,
      fps: option.outputFps,
      sourcePath: source.file,
      outPath: tempOut,
      audioCodec: info.audioCodec,
      signal,
      shouldKeepAudio: rules.isAudioKept,
    })

    const file = await copyRunTempFile({ recordId: source.recordId, source: tempOut })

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

  if (!isRecordSource(record.source) || record.source.recordKind !== 'video') {
    throw new HttpError(400, 'Smooth motion works on videos only')
  }

  const recordId = recordSourceId(record)
  const inputs = SmoothMotionToolInputSchema.parse(record.inputs)

  const output = await runSmoothMotion({
    request: {
      recordId,
      fromVersionId: record.fromVersionId ?? undefined,
      mode: inputs.mode,
    },
    signal,
  })

  return [output]
}
