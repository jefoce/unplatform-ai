import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { ToolOutput } from '@/core/tools/tool-output'

import { removeTempDir } from '../../fs/temp-dir'
import { setProgress } from '../common'
import { runScratchDirPath } from '../tool-run-outputs'
import { countFrames } from './count-frames'
import { assertFrameLimit, evenSize, probeVideo, type VideoInfo } from './frames'
import { isVideoToolMockMode } from './mock'
import { copyOutput } from './output'
import { emitMockClipProgress } from './raw-upscale'

interface ScratchVideo {
  meta: VideoInfo
  totalFrames: number
  tempDir: string
  outPath: string
}

export interface ScratchVideoRunParams {
  id: string
  runId: string
  sourcePath: string
  outName: string
  label: string
  signal: AbortSignal
  tempRoot?: string

  /** Returns the clip that stands in for the result in mock mode. */
  mockClip: (meta: VideoInfo) => Promise<string>

  /** Writes the result to `outPath`. The scratch folder is removed after it, also on failure. */
  process: (video: ScratchVideo) => Promise<void>
}

/**
 * Probe, scratch folder, mock clip, output copy and cleanup of one frame-by-frame video tool.
 * The tool keeps only its own frame work.
 */
export async function runScratchVideo(params: ScratchVideoRunParams): Promise<ToolOutput> {
  const { id, runId, sourcePath, outName, label, signal, tempRoot } = params
  const meta = await probeVideo(sourcePath)
  const totalFrames = await countFrames(sourcePath, meta)

  assertFrameLimit(totalFrames)

  let tempDir = runScratchDirPath(id)

  if (!isNil(tempRoot)) {
    tempDir = path.join(tempRoot, `run-${id}`)
  }

  const outPath = path.join(tempDir, outName)

  await fs.mkdir(tempDir, { recursive: true })

  try {
    if (isVideoToolMockMode()) {
      await fs.copyFile(await params.mockClip(meta), outPath)

      await emitMockClipProgress({
        totalFrames,
        signal,
        onProgress: (progress, etaSeconds) => {
          return setProgress({ id, progress, etaSeconds })
        },
      })
    } else {
      await params.process({ meta, totalFrames, tempDir, outPath })
    }

    const file = await copyOutput({ source: outPath, runId, tempRoot })

    return {
      file,
      kind: 'video',
      ...evenSize(meta),
      durationSec: meta.durationSec,
      label,
    }
  } finally {
    await removeTempDir(tempDir)
  }
}
