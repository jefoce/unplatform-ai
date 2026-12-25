import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

import { buildExportPlan, type ExportSource } from '@/core/editor/export-plan'
import { DEFAULT_EXPORT } from '@/core/editor/export-settings'
import type { EditorProject } from '@/core/editor/types'

const run = promisify(execFile)

interface RenderFramesParams {
  bin: string
  project: EditorProject
  sources: Record<string, ExportSource>
  dir: string
}

/** `x` and `y` are the middle of the light in the picture, in pixels. */
interface GrayFrame {
  x: number
  y: number

  /** All light together, in white pixels. */
  area: number
}

function measure(pixels: Buffer, width: number): GrayFrame {
  let area = 0
  let x = 0
  let y = 0

  for (const [at, value] of pixels.entries()) {
    const light = value / 255

    area += light
    x += light * ((at % width) + 0.5)
    y += light * (Math.floor(at / width) + 0.5)
  }

  return { x: x / area, y: y / area, area }
}

/** Runs the graph of a real export and measures where the light is in every frame. */
export async function renderFrames(params: RenderFramesParams): Promise<GrayFrame[]> {
  const { bin, project, sources, dir } = params
  const outPath = path.join(dir, 'frames.gray')

  const plan = buildExportPlan({
    project,
    settings: DEFAULT_EXPORT,
    sources,
    cubes: {},
    grades: {},
    masks: {},
    outPath,
    dir,
    pictureArgs: ['-pix_fmt', 'gray', '-f', 'rawvideo'],
  })

  for (const { path: file, text } of plan.files) {
    await fs.writeFile(file, text)
  }

  await run(bin, ['-nostdin', '-loglevel', 'error', ...plan.args])

  const { width, height } = project.size
  const bytes = await fs.readFile(outPath)
  const size = width * height

  return Array.from({ length: bytes.length / size }, (_, index) => {
    return measure(bytes.subarray(index * size, (index + 1) * size), width)
  })
}
