import { randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'

import { ToolCreateSchema } from '@/core/api/tools'
import type { ToolKind } from '@/core/edits/tool-availability'
import { isRecordSource, type ToolRecord } from '@/core/schemas/tool-record'
import type { ToolRole } from '@/core/tools/tool-types'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { startTool } from '@/server/jobs/tool-queue'
import { listTools, saveTool } from '@/server/repos/tools'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { assertToolAvailable } from '@/server/tools/availability'
import { toolErrorResponse } from '@/server/tools/common'

export const dynamic = 'force-dynamic'

const ROLE_TOOL_KIND: Partial<Record<ToolRole, ToolKind>> = {
  upscale: 'upscale',
  upscale_video: 'upscale',
  remove_background: 'remove_background',
  remove_background_video: 'remove_background',
  mask_apply: 'mask',
  inpaint: 'mask',
  clean_up: 'clean_up',
  restore: 'restore',
  blur_background: 'blur_background',
  smooth_motion: 'smooth_motion',
}

const VIDEO_ROLES: readonly ToolRole[] = [
  'upscale_video',
  'remove_background_video',
  'smooth_motion',
]

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return jsonResponse(await listTools())
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = ToolCreateSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const { role, engine, source, fromVersionId, inputs, toolOptions, binding, sessionId } =
      body.data

    if (engine === 'custom' && isNil(binding)) {
      throw new HttpError(400, 'A custom tool needs a binding')
    }

    if (isRecordSource(source)) {
      const kind = ROLE_TOOL_KIND[role]

      if (!isNil(kind)) {
        await assertToolAvailable({
          kind,
          recordId: source.recordId,
          versionId: fromVersionId ?? null,
          isVideo: VIDEO_ROLES.includes(role),
        })
      }
    }

    const now = new Date().toISOString()

    const record: ToolRecord = {
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
      role,
      engine,
      source,
      fromVersionId,
      inputs,
      toolOptions,
      binding,
      status: 'queued',
      cost: {
        currency: 'USD',
        estimatedUsd: binding?.pricing.usd ?? 0,
        actualUsd: null,
        priceSource: 'unknown',
      },
      outputs: [],
      sessionId,
    }

    const saved = await saveTool(record)

    void startTool(saved.id).catch((error) => {
      console.error('[unplatform-ai] tool start failed', error)
    })

    return jsonResponse(saved, { status: 201 })
  } catch (error) {
    return toolErrorResponse(error)
  }
}
