import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { maskPixels } from '@/core/editor/clip-mask'
import { needsCube } from '@/core/editor/export-grade'
import type { ExportSource } from '@/core/editor/export-plan'
import { clipGrade, gradeCube } from '@/core/editor/looks'
import { contentLayout } from '@/core/editor/picture'
import type { TitleList } from '@/core/editor/title-lists'
import type { EditorClip, EditorProject } from '@/core/editor/types'
import { engineGradeOf, isNeutralGrade } from '@/core/grade/grade'
import { bakedTable, cubeText } from '@/core/grade/grade-cube'

import { HttpError } from '../errors'
import sharp from '../media/sharp'
import { buildTable } from '../tools/grade/engine/table.mjs'
import { sourcePath } from './projects'
import { probeSource } from './source-probe'
import { titleFile } from './title-pictures'

const EMPTY_SIZE = { width: 16, height: 16 }

interface TitleSourceParams {
  clip: EditorClip
  titles: TitleList[]
  dir: string
}

async function titleSource(params: TitleSourceParams): Promise<ExportSource> {
  const { clip, titles, dir } = params

  const list = titles.find((entry) => {
    return entry.clipId === clip.id
  })

  if (isNil(list)) {
    throw new HttpError(400, 'A title picture is missing')
  }

  const file = await titleFile({ list, dir: path.join(dir, `title-${titles.indexOf(list)}`) })
  const probe = await probeSource(file.path.replace('%06d', '000000').replaceAll('%%', '%'))

  return {
    ...file,
    hasAudio: false,
    isMono: false,
    size: probe.size ?? EMPTY_SIZE,
    matrix: 'auto',
    hasAlpha: true,
  }
}

async function fileSource(clip: EditorClip): Promise<ExportSource> {
  const file = await sourcePath(clip.sourceRef)

  if (isNil(file)) {
    throw new HttpError(409, 'A source file is missing')
  }

  const probe = await probeSource(file)
  const isImage = clip.kind === 'image'
  const matrix = isImage ? 'auto' : probe.matrix

  return {
    path: file,
    hasAudio: probe.hasAudio,
    isMono: probe.isMono,
    size: probe.size ?? EMPTY_SIZE,
    matrix,
    hasAlpha: isImage,
  }
}

interface ExportFilesParams {
  project: EditorProject
  titles: TitleList[]

  /** Folder for title pictures and color tables. */
  dir: string
}

export async function exportSources(
  params: ExportFilesParams,
): Promise<Record<string, ExportSource>> {
  const { project, titles, dir } = params
  const sources: Record<string, ExportSource> = {}

  for (const clip of project.clips) {
    if (clip.kind === 'title') {
      sources[clip.id] = await titleSource({ clip, titles, dir })
    } else {
      sources[clip.id] = await fileSource(clip)
    }
  }

  return sources
}

/** Color table files by clip id. */
export async function exportCubes(params: ExportFilesParams): Promise<Record<string, string>> {
  const { project, dir } = params
  const cubes: Record<string, string> = {}

  const graded = project.clips.filter(needsCube)

  for (const [index, clip] of graded.entries()) {
    const file = path.join(dir, `${index}.cube`)

    await fs.writeFile(file, gradeCube(clipGrade(clip)), { mode: 0o600 })
    cubes[clip.id] = file
  }

  return cubes
}

/** Tables of graded clips by clip id. */
export async function exportGrades(params: ExportFilesParams): Promise<Record<string, string>> {
  const { project, dir } = params
  const grades: Record<string, string> = {}

  for (const [index, { id, kind, grade }] of project.clips.entries()) {
    if (isNil(grade) || kind === 'audio' || kind === 'title' || isNeutralGrade(grade)) {
      continue
    }

    const file = path.join(dir, `grade-${index}.cube`)
    const engine = engineGradeOf(grade)
    const table = bakedTable(buildTable(engine), engine.strength)

    await fs.writeFile(file, cubeText(table), { mode: 0o600 })
    grades[id] = file
  }

  return grades
}

/** Longest side of a mask picture. ffmpeg scales it to the clip. */
const MASK_EDGE_MAX = 2048

interface ExportMasksParams {
  project: EditorProject
  sources: Record<string, ExportSource>
  dir: string
}

/** Gray pictures of masks by clip id, in the shape each clip is drawn. */
export async function exportMasks(params: ExportMasksParams): Promise<Record<string, string>> {
  const { project, sources, dir } = params
  const masks: Record<string, string> = {}

  for (const [index, clip] of project.clips.entries()) {
    const source = sources[clip.id]

    if (isNil(clip.mask) || isNil(source) || clip.kind === 'title' || clip.kind === 'audio') {
      continue
    }

    const { size } = contentLayout(clip, { canvas: project.size, source: source.size })
    const scale = Math.min(1, MASK_EDGE_MAX / Math.max(size.width, size.height))

    const picture = {
      width: Math.max(2, Math.round(size.width * scale)),
      height: Math.max(2, Math.round(size.height * scale)),
    }

    const file = path.join(dir, `mask-${index}.png`)

    await sharp(maskPixels(clip.mask, picture), { raw: { ...picture, channels: 1 } })
      .toColourspace('b-w')
      .png()
      .toFile(file)

    masks[clip.id] = file
  }

  return masks
}
