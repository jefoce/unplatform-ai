import { randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'

import { ToolCreateSchema } from '@/core/api/tools'
import { newToolPriceSource } from '@/core/pricing/source'
import { isRecordSource, type ToolRecord } from '@/core/schemas/tool-record'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import { toolKindForRole } from '@/core/tools/tool-catalog'
import {
  type ToolInputs,
  ToolInputSchemaByRole,
  UpscaleToolInputSchema,
} from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import { isVideoToolRole } from '@/core/tools/tool-types'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { startTool } from '@/server/jobs/tool-queue'
import { listTools, saveTool } from '@/server/repos/tools'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { toolEstimate } from '@/server/services/tool-estimate'
import { assertToolAvailable } from '@/server/tools/availability'
import { toolErrorResponse } from '@/server/tools/common'

export const dynamic = 'force-dynamic'

function scaleOf(inputs: ToolInputs, kind: ToolKind | null): UpscaleScale | null {
  if (kind !== 'upscale') {
    return null
  }

  const parsed = UpscaleToolInputSchema.safeParse(inputs)

  if (!parsed.success) {
    return null
  }

  return parsed.data.scale
}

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

    const roleInputs = ToolInputSchemaByRole[role].safeParse(inputs)

    if (!roleInputs.success) {
      return zodError(roleInputs.error)
    }

    const { origin, destination } = body.data

    if (engine === 'custom' && isNil(binding)) {
      throw new HttpError(400, 'A custom tool needs a binding')
    }

    const kind = toolKindForRole(role)
    const isRecord = isRecordSource(source)
    const recordId = isRecord ? source.recordId : null

    if (!isNil(kind)) {
      await assertToolAvailable({
        kind,
        recordId,
        versionId: fromVersionId ?? null,
        isVideo: isVideoToolRole(role),
        scale: scaleOf(inputs, kind),
      })
    }

    const now = new Date().toISOString()
    const estimate = await toolEstimate(binding)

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
        estimatedUsd: engine === 'builtin' ? 0 : estimate,
        actualUsd: engine === 'builtin' ? 0 : null,
        priceSource: newToolPriceSource(engine, estimate),
      },
      outputs: [],
      sessionId,
      origin,
      destination: destination ?? 'version',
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
