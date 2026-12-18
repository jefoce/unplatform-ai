'use client'

import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import { toolSourceForCreate } from '@/core/schemas/tool-record'
import type { CleanUpEngineId } from '@/core/tools/clean-up'
import {
  type ModelMissingBody,
  TOOL_MODEL_MISSING_ERROR,
  ToolErrorBodySchema,
} from '@/core/tools/tool-types'
import { deleteMaskFiles, uploadMaskPng } from '@/lib/api/masks'
import { previewCleanUp } from '@/lib/api/tools'
import { ApiError } from '@/lib/fetcher'

import type { MaskEditorTarget } from '../mask/use-mask-target'
import { openMissingModels } from '../open-missing-models'
import type { ToolModelDownload } from '../use-tool-model-download'
import type { CleanUpPreviewResult } from './clean-up-preview-state'
import { cleanUpSourceOf } from './clean-up-source'

export interface RunCleanUpPreviewParams {
  mask: string
  base: string | null
  replace: boolean
}

export interface MissingModelParams {
  request: RunCleanUpPreviewParams
  body: ModelMissingBody
}

interface UseCleanUpPreviewRunParams {
  target: MaskEditorTarget | null
  engine: CleanUpEngineId | null
  download: ToolModelDownload
  onResult: (result: CleanUpPreviewResult, replace: boolean) => void
  onMissingModel: (params: MissingModelParams) => void
}

export interface CleanUpPreviewRunState {
  isRunning: boolean
  error: string | null
  showError: (cause: unknown) => void
  run: (params: RunCleanUpPreviewParams) => Promise<void>
}

interface RunHookLatest {
  target: MaskEditorTarget | null
  engine: CleanUpEngineId | null
  download: ToolModelDownload
  onResult: (result: CleanUpPreviewResult, replace: boolean) => void
  onMissingModel: (params: MissingModelParams) => void
}

function missingModelBodyOf(cause: unknown): ModelMissingBody | null {
  if (!(cause instanceof ApiError) || isNil(cause.body)) {
    return null
  }

  const parsed = ToolErrorBodySchema.safeParse(cause.body)

  if (!parsed.success || parsed.data.code !== TOOL_MODEL_MISSING_ERROR) {
    return null
  }

  return parsed.data
}

function useAbortAllOnUnmount(controllersRef: RefObject<Set<AbortController>>): void {
  useEffect(() => {
    const controllers = controllersRef.current

    return () => {
      for (const controller of controllers) {
        controller.abort()
      }
    }
  }, [controllersRef])
}

interface AbortHandles {
  abortRef: RefObject<AbortController | null>
  controllersRef: RefObject<Set<AbortController>>
}

function startAbort(params: AbortHandles): AbortController {
  const { abortRef, controllersRef } = params

  abortRef.current?.abort()

  const controller = new AbortController()

  controllersRef.current.add(controller)
  abortRef.current = controller

  return controller
}

/**
 * Drops the transient preview mask once the request is answered.
 */
function discardMask(maskId: string | null): void {
  if (isNil(maskId)) {
    return
  }

  void deleteMaskFiles([maskId]).catch(() => {})
}

/**
 * Owns the preview request. A newer request always wins over an older
 * response, and an engine change reruns the visible selection.
 */
export function useCleanUpPreviewRun(params: UseCleanUpPreviewRunParams): CleanUpPreviewRunState {
  const { target, engine, download, onResult, onMissingModel } = params
  const [isRunning, setIsRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const controllersRef = useRef(new Set<AbortController>())
  const latestRef = useRef<RunHookLatest>({ target, engine, download, onResult, onMissingModel })

  useLayoutEffect(() => {
    latestRef.current = { target, engine, download, onResult, onMissingModel }
  })

  useAbortAllOnUnmount(controllersRef)

  const showError = useCallback((cause: unknown): void => {
    const latest = latestRef.current

    setError(messageOf(cause, 'Clean up preview failed'))

    if (cause instanceof ApiError && !isNil(cause.body)) {
      const parsed = ToolErrorBodySchema.safeParse(cause.body)

      if (parsed.success) {
        openMissingModels(latest.download, parsed.data)
      }
    }
  }, [])

  const run = useCallback(
    async (request: RunCleanUpPreviewParams): Promise<void> => {
      const latest = latestRef.current
      const { target: currentTarget, engine: currentEngine } = latest

      if (isNil(currentTarget) || isNil(currentEngine)) {
        return
      }

      const source = cleanUpSourceOf(currentTarget)

      if (isNil(source)) {
        return
      }

      const id = requestRef.current + 1
      const controller = startAbort({ abortRef, controllersRef })

      requestRef.current = id
      setIsRunning(true)
      setError(null)
      let maskId: string | null = null

      try {
        maskId = await uploadMaskPng(request.mask, controller.signal)

        const response = await previewCleanUp(
          {
            source: toolSourceForCreate(source),
            base: request.base ?? undefined,
            maskId,
            engine: currentEngine,
          },
          controller.signal,
        )

        if (requestRef.current !== id) {
          return
        }

        latest.onResult({ ...response, base: request.base, mask: request.mask }, request.replace)
      } catch (cause) {
        if (requestRef.current === id) {
          const body = missingModelBodyOf(cause)

          if (isNil(body)) {
            showError(cause)
          } else {
            latest.onMissingModel({ request, body })
          }
        }
      } finally {
        discardMask(maskId)
        controllersRef.current.delete(controller)

        if (requestRef.current === id) {
          abortRef.current = null
          setIsRunning(false)
        }
      }
    },
    [showError],
  )

  return { isRunning, error, showError, run }
}
