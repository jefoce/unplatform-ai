import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { filmFrame } from '@/core/grade/film-time'
import type { EngineGrade } from '@/core/grade/grade'
import { etaSecondsOf } from '@/core/progress'
import type { ToolOutput } from '@/core/tools/tool-output'

import { removeTempDir } from '../../fs/temp-dir'
import { setProgress } from '../common'
import { copyRunTempFile, runScratchDirPath } from '../tool-run-outputs'
import { countFrames } from '../video/count-frames'
import { assertFrameLimit, evenSize, probeVideo, videoContainerFor } from '../video/frames'
import { openRawEncoder, type RawFramesEncoder, readRawFrames } from '../video/raw-frames'
import { assertRawFrameCounts } from '../video/raw-matting'
import { gradeFrames } from './grade-frames'
import { assertGradableVideo } from './video-limits'

export interface RunGradeVideoParams {
  id: string
  runId: string
  sourcePath: string
  settings: EngineGrade
  signal: AbortSignal
}

/**
 * Grades every frame of a clip and copies its audio.
 */
export async function runGradeVideo(params: RunGradeVideoParams): Promise<ToolOutput> {
  const { id, runId, sourcePath, settings, signal } = params
  const meta = await probeVideo(sourcePath)

  assertGradableVideo(meta)

  const total = await countFrames(sourcePath, meta)

  assertFrameLimit(total)

  const { width, height } = meta
  const tempDir = runScratchDirPath(id)
  const outPath = path.join(tempDir, `graded.${videoContainerFor(sourcePath)}`)

  const startedAt = Date.now()
  let encoder: RawFramesEncoder | null = null

  try {
    await fs.mkdir(tempDir, { recursive: true })
    const output = openRawEncoder({ ...meta, outPath, sourcePath, signal })

    encoder = output

    const counts = await gradeFrames({
      size: { width, height },
      channels: 3,
      settings,
      frames: readRawFrames({ ...meta, sourcePath, signal }),
      filmFrameOf: (index) => {
        return filmFrame(index / meta.fps)
      },
      write: async (frame, index) => {
        await output.write(frame)

        await setProgress({
          id,
          progress: Math.min(99, Math.round(((index + 1) / total) * 100)),
          etaSeconds: etaSecondsOf({
            done: index + 1,
            total,
            elapsedMs: Date.now() - startedAt,
          }),
        })
      },
      signal,
    })

    assertRawFrameCounts({ ...counts, totalFrames: total })
    await output.close()

    return {
      file: await copyRunTempFile({ recordId: runId, source: outPath }),
      kind: 'video',
      ...evenSize(meta),
      durationSec: meta.durationSec,
      hasAlpha: false,
    }
  } catch (error) {
    await encoder?.abort()

    throw error
  } finally {
    await removeTempDir(tempDir)
  }
}
