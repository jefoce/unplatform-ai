import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { EditorPreviewBody } from '@/core/editor/api'
import { PREVIEW_ARGS } from '@/core/editor/export-formats'
import type { ExportSource } from '@/core/editor/export-plan'
import { DEFAULT_EXPORT } from '@/core/editor/export-settings'
import { clipEndFrame } from '@/core/editor/timeline-math'
import type { EditorClip, EditorProject } from '@/core/editor/types'

import { removeTempDir } from '../fs/temp-dir'
import { STORAGE_TMP_DIR } from '../paths'
import { createLimiter } from '../sync/limiter'
import { runExport } from './export-run'
import { prepareRender } from './prepare-render'
import { editorMediaFile } from './proxies'
import { probeSource } from './source-probe'

const limiter = createLimiter('editorPreviewQueue', 1)

/** Small copies decode many times faster than the originals. */
async function lightSource(clip: EditorClip, source: ExportSource): Promise<ExportSource> {
  if (clip.kind !== 'video') {
    return source
  }

  const file = await editorMediaFile('video', clip.sourceRef)
  const { size } = await probeSource(file)

  return { ...source, path: file, size: size ?? source.size, matrix: 'bt709' }
}

async function lightenSources(
  project: EditorProject,
  sources: Record<string, ExportSource>,
): Promise<void> {
  for (const clip of project.clips) {
    const source = sources[clip.id]

    if (!isNil(source)) {
      sources[clip.id] = await lightSource(clip, source)
    }
  }
}

/** Clips of the window, with the neighbors that share a transition with them. */
function windowProject(body: EditorPreviewBody): EditorProject {
  const { project, fromFrame, toFrame } = body

  const clips = project.clips.filter((clip) => {
    const isInside = clip.startFrame < toFrame && clipEndFrame(clip) > fromFrame

    return clip.kind !== 'audio' && isInside
  })

  return { ...project, clips }
}

async function render(body: EditorPreviewBody, signal: AbortSignal): Promise<Buffer> {
  const { mode, titles, fromFrame, toFrame } = body
  const project = windowProject(body)
  const dir = path.join(STORAGE_TMP_DIR, `editor-piece-${randomUUID()}`)
  const outPath = path.join(dir, 'piece.mp4')

  await fs.mkdir(dir, { recursive: true, mode: 0o700 })

  try {
    const { args } = await prepareRender({
      project,
      titles,
      settings: DEFAULT_EXPORT,
      outPath,
      dir,
      span: { fromFrame, toFrame },
      signal,
      pictureArgs: PREVIEW_ARGS,
      changeSources: async (sources, drawn) => {
        if (mode === 'performance') {
          await lightenSources(drawn, sources)
        }
      },
    })

    await runExport({
      args,
      durationSec: (toFrame - fromFrame) / project.fps,
      signal,
      onProgress: () => {},
    })

    return await fs.readFile(outPath)
  } finally {
    await removeTempDir(dir)
  }
}

/** Renders a few seconds of a project. Nothing stays on disk, the client keeps it in memory. */
export function renderPreviewPiece(body: EditorPreviewBody, signal: AbortSignal): Promise<Buffer> {
  return limiter.run(() => {
    signal.throwIfAborted()

    return render(body, signal)
  })
}
