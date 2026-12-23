import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'

import { isNil } from 'lodash-es'

import { cleanUpSizeLimitMessage, isCleanUpSizeAllowed } from '@/core/edits/tool-availability'
import { isOneOf } from '@/core/guards'
import { CLEAN_UP_ENGINES, type CleanUpEngine, type CleanUpEngineId } from '@/core/tools/clean-up'
import {
  type CleanUpApplyRequest,
  type CleanUpApplyResponse,
  CleanUpApplyResponseSchema,
  type CleanUpCancelRequest,
  type CleanUpPreviewRequest,
  type CleanUpPreviewResponse,
  CleanUpPreviewResponseSchema,
} from '@/core/tools/clean-up-preview'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'

import { HttpError } from '../../errors'
import { readMaskPng } from '../../mask-files'
import { readMaskRaw } from '../mask/pixels'
import { resolveSource } from '../source'
import { runLocalToolPreview } from '../tool-local-task'
import { applyUploadPreview } from './apply-upload'
import { appendCleanUpVersion, builtinResult } from './run'
import {
  type CleanUpSession,
  cleanUpSourceOfSession,
  type CleanUpWorking,
  readCleanUpWorking,
  removeCleanUpSession,
  sessionSourceOf,
  storeCleanUpResult,
  writeCleanUpSession,
} from './temp'

interface PreviewSource {
  sessionId: string
  file: string
  width: number
  height: number
  session: CleanUpSession | null
}

function previewEngineOf(engine: CleanUpEngine): CleanUpEngineId {
  if (!isOneOf(CLEAN_UP_ENGINES, engine)) {
    throw new HttpError(400, 'A custom Clean up runs as a custom tool')
  }

  return engine
}

async function previewBaseOf(token: string | undefined): Promise<CleanUpWorking | null> {
  if (isNil(token)) {
    return null
  }

  const base = await readCleanUpWorking(token)

  if (isNil(base)) {
    throw new HttpError(404, 'Preview not found')
  }

  return base
}

async function previewSourceOf(
  request: CleanUpPreviewRequest,
  base: CleanUpWorking | null,
): Promise<PreviewSource> {
  if (!isNil(base)) {
    return {
      sessionId: base.sessionId,
      file: base.file,
      width: base.result.width,
      height: base.result.height,
      session: null,
    }
  }

  const source = await resolveSource(request.source, TOOL_CATALOG.clean_up.verb)

  return {
    sessionId: randomUUID(),
    file: source.file,
    width: source.width,
    height: source.height,
    session: { ...sessionSourceOf(source), results: [] },
  }
}

interface PreviewMaskParams {
  maskId: string
  width: number
  height: number
}

async function previewMaskOf(params: PreviewMaskParams): Promise<Uint8Array> {
  const { maskId, width, height } = params
  const png = await readMaskPng(maskId)

  if (isNil(png)) {
    throw new HttpError(404, 'Mask not found')
  }

  return readMaskRaw({ png, width, height })
}

interface RunPreviewParams {
  request: CleanUpPreviewRequest
  signal?: AbortSignal
}

/**
 * Runs one preview against the current image or the previous result.
 * The engine work shares the local tool queue and the model pool.
 */
export async function runCleanUpPreview(params: RunPreviewParams): Promise<CleanUpPreviewResponse> {
  const { request, signal } = params
  const engine = previewEngineOf(request.engine)
  const base = await previewBaseOf(request.base)
  const source = await previewSourceOf(request, base)

  if (!isCleanUpSizeAllowed({ width: source.width, height: source.height })) {
    throw new HttpError(409, cleanUpSizeLimitMessage())
  }

  const mask = await previewMaskOf({
    maskId: request.maskId,
    width: source.width,
    height: source.height,
  })

  const result = await runLocalToolPreview({
    label: `${TOOL_CATALOG.clean_up.label} preview`,
    signal,
    task: () => {
      return builtinResult({ sourceFile: source.file, mask, engine, signal })
    },
  })

  if (!isNil(source.session)) {
    await writeCleanUpSession(source.sessionId, source.session)
  }

  const stored = await storeCleanUpResult({
    sessionId: source.sessionId,
    data: result.data,
    ext: result.ext,
    width: result.width,
    height: result.height,
    hasAlpha: result.hasAlpha,
  })

  return CleanUpPreviewResponseSchema.parse({
    workingToken: stored.token,
    url: stored.url,
    width: result.width,
    height: result.height,
  })
}

interface ApplyPreviewParams {
  request: CleanUpApplyRequest
  signal?: AbortSignal
}

/**
 * E2E hook that keeps an apply in flight long enough to cancel it.
 */
async function holdApplyForE2e(): Promise<void> {
  if (process.env.E2E !== '1') {
    return
  }

  const holdMs = Number(process.env.E2E_CLEAN_UP_APPLY_HOLD_MS)

  if (!Number.isFinite(holdMs) || holdMs <= 0) {
    return
  }

  await new Promise((resolve) => {
    setTimeout(resolve, holdMs)
  })
}

/**
 * Stores the visible preview result as one version, then drops its
 * working folder.
 */
export async function applyCleanUpPreview(
  params: ApplyPreviewParams,
): Promise<CleanUpApplyResponse> {
  const { request, signal } = params

  signal?.throwIfAborted()

  const working = await readCleanUpWorking(request.workingToken)

  if (isNil(working)) {
    throw new HttpError(404, 'Preview not found')
  }

  if (working.session.recordId === '') {
    const response = await applyUploadPreview({ working, engine: request.engine ?? 'fast' })

    await removeCleanUpSession(working.sessionId)

    return response
  }

  const source = cleanUpSourceOfSession(working.session)
  const data = await fs.readFile(working.file)

  await holdApplyForE2e()
  signal?.throwIfAborted()

  const result = await appendCleanUpVersion({
    source,
    signal,
    result: {
      data,
      width: working.result.width,
      height: working.result.height,
      ext: working.result.ext,
      hasAlpha: working.result.hasAlpha,
    },
  })

  await removeCleanUpSession(working.sessionId)

  return CleanUpApplyResponseSchema.parse({ versionId: result.versionId })
}

interface CancelPreviewParams {
  request: CleanUpCancelRequest
}

/**
 * Drops the working folder of a preview chain. A missing token is a no-op.
 */
export async function cancelCleanUpPreview(params: CancelPreviewParams): Promise<void> {
  const { workingToken } = params.request

  if (isNil(workingToken)) {
    return
  }

  const working = await readCleanUpWorking(workingToken)

  if (isNil(working)) {
    return
  }

  await removeCleanUpSession(working.sessionId)
}

/**
 * Resolves the working image file behind a preview token.
 */
export async function readCleanUpWorkingFile(token: string): Promise<string | null> {
  const working = await readCleanUpWorking(token)

  return working?.file ?? null
}
