import 'server-only'

import { isNil } from 'lodash-es'

import { BLUR_PREVIEW_MAX_SIDE_PX } from '@/core/constants'
import type { DepthMode } from '@/core/models/model-constants'
import type { BlurBackgroundRequest, BlurPreviewRequest } from '@/core/tools/blur-background'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolOutput } from '@/core/tools/tool-output'

import { HttpError } from '../../errors'
import { countBlurPreviewRender } from '../../services/blur-preview-renders'
import { raceAbort } from '../../sync/race-abort'
import { createTtlCache, type TtlLoadResult } from '../../sync/ttl-cache'
import { encodeResult } from '../clean-up/compose'
import { resolveToolSource, type SourceImage } from '../source'
import { runLocalToolPreview } from '../tool-local-task'
import { createDepthSetup } from './depth'
import {
  blurPixels,
  type DepthMap,
  focusBandPixels,
  normalizeDepth,
  orientDepth,
  type RgbaImage,
} from './engine'
import { runBlurToolJob } from './job'
import { previewDepthOf } from './preview-depth'
import { readSource, resized, type RgbaSource } from './read'
import type { DepthExecutor } from './session'
import { createSubjectReader, loadSubjectMask } from './subject'

interface ReadDepthParams {
  image: RgbaImage
  executor: DepthExecutor
  depthMode: DepthMode
  signal?: AbortSignal
}

interface RunBlurParams {
  request: BlurBackgroundRequest
  source: SourceImage
  signal?: AbortSignal
}

interface RunPreviewParams {
  request: BlurPreviewRequest
  signal?: AbortSignal
}

interface BlurPreviewSource {
  image: RgbaSource
  depth: DepthMap
  subject: DepthMap | null
}

export interface BlurPreviewResult {
  image: string
  band?: string
  depth?: string
  focusDepth?: number
}

// The decoded image rides with the depth map, so a strength change skips the decode.
const previewCache = createTtlCache<BlurPreviewSource>({
  key: 'blurPreview',
  okTtlMs: 10 * 60_000,
  failTtlMs: 30_000,
})

// The encoded image rides with its exact request, so a repeat request skips the blur and encode.
const previewResultCache = createTtlCache<BlurPreviewResult>({
  key: 'blurPreviewResult',
  okTtlMs: 60_000,
  failTtlMs: 30_000,
})

function focusCacheKey(focus: number | null | undefined): string {
  if (isNil(focus)) {
    return 'auto'
  }

  return String(focus)
}

function previewSourceKey(request: BlurPreviewRequest): string {
  if (!isNil(request.uploadId)) {
    return `upload:${request.uploadId}`
  }

  return `${request.recordId ?? ''}:${request.versionId ?? 'cover'}`
}

function previewResultId(request: BlurPreviewRequest): string {
  return `${previewSourceKey(request)}:${String(request.strength)}:${focusCacheKey(request.focus)}:${String(request.maxSide)}`
}

async function loadDepth(params: ReadDepthParams): Promise<DepthMap> {
  const { image, executor, depthMode, signal } = params
  const small = await resized({ image, maxSide: BLUR_PREVIEW_MAX_SIDE_PX })
  const map = await executor.run(small, signal)

  return {
    data: orientDepth(normalizeDepth(map.data), depthMode),
    width: map.width,
    height: map.height,
  }
}

export async function runBlurBackground(params: RunBlurParams): Promise<ToolOutput> {
  const { request, source, signal } = params

  const depthSetup = await createDepthSetup()

  if (!isNil(depthSetup.config) && !isNil(depthSetup.executor.runImageJob)) {
    return runBlurToolJob({
      sourceFile: source.file,
      strength: request.strength,
      focus: request.focus,
      depth: depthSetup.config,
      depthMode: depthSetup.depthMode,
      executor: depthSetup.executor,
      subjectReader: await createSubjectReader(),
      signal,
    })
  }

  const image = await readSource(source.file)
  const subjectReader = await createSubjectReader()

  const depth = await loadDepth({
    image,
    executor: depthSetup.executor,
    depthMode: depthSetup.depthMode,
    signal,
  })

  let subject: DepthMap | undefined

  if (!isNil(subjectReader)) {
    subject = await loadSubjectMask({ source: source.file, reader: subjectReader, signal })
  }

  const pixels = await blurPixels({
    image,
    depth,
    strength: request.strength,
    focus: request.focus,
    subject,
  })

  const encoded = await encodeResult({
    pixels,
    width: image.width,
    height: image.height,
    format: image.format,
  })

  signal?.throwIfAborted()

  return {
    data: encoded.data,
    ext: encoded.ext,
    kind: 'image',
    width: image.width,
    height: image.height,
    hasAlpha: image.hasAlpha,
    label: TOOL_CATALOG.blur_background.label,
  }
}

export function runBlurPreview(params: RunPreviewParams): Promise<BlurPreviewResult> {
  const { request, signal } = params

  return raceAbort(
    runLocalToolPreview({
      label: `${TOOL_CATALOG.blur_background.label} preview`,
      signal,
      task: () => {
        return previewBlur({ request })
      },
    }),
    signal,
  )
}

/**
 * A shared preview never follows one caller's abort. A cancelled request stops
 * waiting, the render finishes for whoever opens the same preview next.
 */
function previewBlur(params: RunPreviewParams): Promise<BlurPreviewResult> {
  const { request } = params

  return previewResultCache.get(previewResultId(request), async () => {
    const value = await renderBlurPreview({ request })

    return { value, isOk: true } satisfies TtlLoadResult<BlurPreviewResult>
  })
}

async function resolvePreviewSource(request: BlurPreviewRequest): Promise<SourceImage> {
  if (!isNil(request.uploadId)) {
    return resolveToolSource({
      record: { source: { uploadId: request.uploadId } },
      fromVersionId: null,
      kind: 'image',
      action: 'Blur preview',
    })
  }

  if (isNil(request.recordId)) {
    throw new HttpError(400, 'Blur preview needs a record or an upload')
  }

  return resolveToolSource({
    record: { source: { recordKind: 'image', recordId: request.recordId } },
    fromVersionId: request.versionId ?? null,
    kind: 'image',
    action: 'Blur preview',
  })
}

async function renderBlurPreview(params: RunPreviewParams): Promise<BlurPreviewResult> {
  const { request } = params

  countBlurPreviewRender()

  const cached = await previewCache.get(previewSourceKey(request), async () => {
    const source = await resolvePreviewSource(request)

    const image = await readSource(source.file)
    const depthSetup = await createDepthSetup()
    const subjectReader = await createSubjectReader()

    const depth = await loadDepth({
      image,
      executor: depthSetup.executor,
      depthMode: depthSetup.depthMode,
    })

    let subject: DepthMap | null = null

    if (!isNil(subjectReader)) {
      subject = await loadSubjectMask({ source: source.file, reader: subjectReader })
    }

    return {
      value: { image, depth, subject },
      isOk: true,
    } satisfies TtlLoadResult<BlurPreviewSource>
  })

  const preview = await resized({ image: cached.image, maxSide: request.maxSide })

  const pixels = await blurPixels({
    image: preview,
    depth: cached.depth,
    strength: request.strength,
    focus: request.focus,
    subject: cached.subject ?? undefined,
  })

  const encoded = await encodeResult({
    pixels,
    width: preview.width,
    height: preview.height,
    format: 'png',
  })

  let band: string | undefined

  if (!isNil(request.focus)) {
    const bandPixels = focusBandPixels({
      depth: cached.depth,
      width: preview.width,
      height: preview.height,
      focus: request.focus,
    })

    const encodedBand = await encodeResult({
      pixels: bandPixels,
      width: preview.width,
      height: preview.height,
      format: 'png',
    })

    band = `data:image/png;base64,${encodedBand.data.toString('base64')}`
  }

  const previewDepth = await previewDepthOf({
    sourceKey: previewSourceKey(request),
    maxSide: request.maxSide,
    focus: request.focus,
    depth: cached.depth,
    subject: cached.subject,
    width: preview.width,
    height: preview.height,
  })

  return {
    image: `data:image/png;base64,${encoded.data.toString('base64')}`,
    band,
    depth: previewDepth.depth,
    focusDepth: previewDepth.focusDepth,
  }
}
