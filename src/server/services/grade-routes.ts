import 'server-only'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { GradeLookCreateSchema } from '@/core/grade/looks'

import { HttpError } from '../errors'
import { jsonResponse, zodError } from '../http'
import { listGradeLooks, removeGradeLook, saveGradeLook } from '../repos/grade-looks'
import { readVersionGrade } from '../repos/grades'
import { readJsonBody } from '../request-guard'

const GradeParamsSchema = z.object({ 'version-id': z.uuid() })
const LookParamsSchema = z.object({ 'look-id': z.uuid() })

/** Settings of one graded version. */
export async function readGradeResponse(params: unknown): Promise<Response> {
  const parsed = GradeParamsSchema.safeParse(params)

  if (!parsed.success) {
    return zodError(parsed.error)
  }

  const grade = await readVersionGrade(parsed.data['version-id'])

  if (isNil(grade)) {
    throw new HttpError(404, 'This version has no Adjust settings')
  }

  return jsonResponse(grade)
}

/** Looks the user saved. */
export async function listLooksResponse(): Promise<Response> {
  return jsonResponse(await listGradeLooks())
}

export async function saveLookResponse(request: Request): Promise<Response> {
  const body = GradeLookCreateSchema.safeParse(await readJsonBody(request))

  if (!body.success) {
    return zodError(body.error)
  }

  return jsonResponse(await saveGradeLook(body.data), { status: 201 })
}

export async function removeLookResponse(params: unknown): Promise<Response> {
  const parsed = LookParamsSchema.safeParse(params)

  if (!parsed.success) {
    return zodError(parsed.error)
  }

  await removeGradeLook(parsed.data['look-id'])

  return new Response(null, { status: 204 })
}
