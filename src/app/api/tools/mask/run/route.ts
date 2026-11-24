import { randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'

import { MaskRunSchema } from '@/core/api/tools'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { startTool } from '@/server/jobs/tool-queue'
import { readEditStack } from '@/server/repos/edit-stacks'
import { saveTool } from '@/server/repos/tools'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { assertToolAvailable } from '@/server/tools/availability'
import { resolveSource, type SourceImage } from '@/server/tools/source'

export const dynamic = 'force-dynamic'

interface MaskRunParams {
  recordId: string
  versionId: string | null
  endpointId: string
  modelId: string
  prompt: string
}

interface TargetVersionParams {
  source: SourceImage
  versionId: string | null
}

async function targetVersion(params: TargetVersionParams): Promise<EditVersion | undefined> {
  const { source, versionId } = params
  const stack = await readEditStack(source.recordId)

  if (!isNil(source.parentVersionId)) {
    return stack?.versions.find((entry) => {
      return entry.id === source.parentVersionId
    })
  }

  if (!isNil(versionId)) {
    const exact = stack?.versions.find((entry) => {
      return entry.id === versionId
    })

    if (!isNil(exact)) {
      return exact
    }
  }

  return stack?.versions.find((entry) => {
    return isNil(entry.parentId)
  })
}

async function masksOf(params: TargetVersionParams): Promise<string[]> {
  const version = await targetVersion(params)

  return version?.masks ?? []
}

interface RunRecordParams extends MaskRunParams {
  masks: string[]
}

function runRecordOf(params: RunRecordParams): ToolRecord {
  const { recordId, versionId, endpointId, modelId, prompt, masks } = params
  const now = new Date().toISOString()

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    role: 'inpaint',
    engine: 'custom',
    source: { recordKind: 'image', recordId, outputId: versionId ?? undefined },
    inputs: { prompt },
    masks,
    binding: {
      provider: 'custom',
      endpointId,
      modelId,
      pricing: { mode: 'model', usd: 0 },
    },
    status: 'queued',
    cost: {
      currency: 'USD',
      estimatedUsd: 0,
      actualUsd: null,
      priceSource: 'unknown',
    },
    outputs: [],
  }
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const parsed = MaskRunSchema.safeParse(await readJsonBody(request))

    if (!parsed.success) {
      return zodError(parsed.error)
    }

    const data = parsed.data

    await assertToolAvailable({
      kind: 'mask',
      recordId: data.recordId,
      versionId: data.versionId,
      isVideo: false,
    })

    const source = await resolveSource(
      { recordKind: 'image', recordId: data.recordId, outputId: data.versionId ?? undefined },
      'Run with',
    )

    const masks = await masksOf({ source, versionId: data.versionId })

    if (masks.length === 0) {
      throw new HttpError(400, 'Draw a mask before running with a model')
    }

    const saved = await saveTool(runRecordOf({ ...data, masks }))

    void startTool(saved.id).catch((error) => {
      console.error('[unplatform-ai] mask run start failed', error)
    })

    return jsonResponse(saved, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
