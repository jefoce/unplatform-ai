'use client'

import { isNil } from 'lodash-es'
import useSWR from 'swr'

import { type Grade, NEUTRAL_GRADE } from '@/core/grade/grade'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { isRecordSource, type ToolSource } from '@/core/schemas/tool-record'
import { getVersionGrade } from '@/lib/api/grades'

import { readRunStack } from '../tool-run-version'
import type { GradeEditorRequest } from './grade-editor-store'
import { mediaSrcOf } from './grade-media'

/**
 * What the editor works on. A graded version opens on the version it was made from, with
 * its sliders, so grades never stack by accident.
 */
export interface GradeTarget {
  source: ToolSource
  versionId: string | null
  src: string
  isVideo: boolean
  grade: Grade
  isRegrade: boolean
}

async function loadTarget(request: GradeEditorRequest): Promise<GradeTarget> {
  const { source, isVideo } = request
  const plain = { source, isVideo, grade: NEUTRAL_GRADE, isRegrade: false }

  if (!isRecordSource(source)) {
    return { ...plain, versionId: null, src: await mediaSrcOf({ source, versionId: null }) }
  }

  const stack = await readRunStack(source.recordId)
  const wantedId = request.versionId ?? stack?.coverId ?? null

  const version: EditVersion | undefined = stack?.versions.find((entry) => {
    return entry.id === wantedId || entry.toolId === wantedId
  })

  if (isNil(version)) {
    return { ...plain, versionId: null, src: await mediaSrcOf({ source, versionId: null }) }
  }

  const grade = await getVersionGrade(version.id)

  if (isNil(grade) || isNil(version.parentId)) {
    const src = await mediaSrcOf({ source, versionId: version.id })

    return { ...plain, versionId: version.id, src }
  }

  const src = await mediaSrcOf({ source, versionId: version.parentId })

  return { ...plain, versionId: version.parentId, src, grade, isRegrade: true }
}

interface GradeTargetState {
  target: GradeTarget | null
  error: Error | null
}

export function useGradeTarget(request: GradeEditorRequest, sessionId: number): GradeTargetState {
  const { data, error } = useSWR<GradeTarget, Error>(
    ['grade-target', sessionId],
    () => {
      return loadTarget(request)
    },
    { revalidateOnFocus: false, revalidateIfStale: false, shouldRetryOnError: false },
  )

  return { target: data ?? null, error: error ?? null }
}
