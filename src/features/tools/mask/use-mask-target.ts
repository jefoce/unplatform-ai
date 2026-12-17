import { useMemo } from 'react'
import { isNil } from 'lodash-es'
import useSWR from 'swr'

import { editCoverRef, formatEditVersionLabel } from '@/core/edits/edit-stack-types'
import { versionById, versionNumberFor } from '@/core/edits/version-tree'
import type { MaskArea } from '@/core/mask/areas'
import { type EditStack, EditStackSchema, type EditVersion } from '@/core/schemas/edit-stack'
import type { ToolDestination } from '@/core/tools/tool-origin'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { MaskEditorRef } from '@/features/shared/mask-editor-request'
import { getEditStack } from '@/lib/api/edits'
import { mediaUrl } from '@/lib/api/media-urls'
import { editStackKey } from '@/lib/api/swr-keys'
import { isMaskEditVersion } from '@/lib/mask-version-edit'

import type { MaskEditorRequest } from './mask-editor-store'
import type { MaskEditorMode } from './mask-editor-types'
import { versionForTarget } from './mask-target-version'
import type { MaskHistorySize } from './use-mask-history'

export interface MaskEditorTarget {
  recordId: string | null
  uploadId: string | null
  versionId: string | null
  src: string
  width: number
  height: number
  hasAlpha: boolean
  maskRefs: string[]
  maskAreas?: MaskArea[]
  refs?: MaskEditorRef[]
  backdropRef: string | null
  label: string
  mode: MaskEditorMode
  destination?: ToolDestination
  source?: ToolAvailabilityEntry
}

export interface MaskTargetState {
  target: MaskEditorTarget | null
  size: MaskHistorySize | null
  versions: EditVersion[]
  isLoading: boolean
  mutate: () => Promise<EditStack | undefined>
}

interface VersionTargetParams {
  recordId: string
  request: MaskEditorRequest
  version: EditVersion
  versionNumber: number | null
  coverId: string | undefined
  maskAreas: MaskArea[]
}

interface ResolveTargetParams {
  request: MaskEditorRequest | null
  stack: EditStack | null
}

interface MaskAreasForVersionParams {
  version: EditVersion
  coverId: string | undefined
  request: MaskEditorRequest
}

function uploadTargetOf(request: MaskEditorRequest): MaskEditorTarget {
  return {
    recordId: null,
    uploadId: request.uploadId,
    versionId: null,
    src: request.src,
    width: request.width,
    height: request.height,
    hasAlpha: request.hasAlpha,
    maskRefs: request.maskRefs ?? [],
    maskAreas: request.maskAreas ?? [],
    refs: request.refs ?? [],
    backdropRef: `uploads/${request.uploadId}`,
    label: 'mask primary',
    mode: request.mode ?? 'mask',
    destination: request.destination,
    source: request.source,
  }
}

interface BackdropRefParams {
  recordId: string
  versionId: string | null
}

function backdropRefOf(params: BackdropRefParams): string | null {
  if (isNil(params.versionId)) {
    return null
  }

  return editCoverRef({ recordId: params.recordId, versionId: params.versionId })
}

function savedOutputTargetOf(recordId: string, request: MaskEditorRequest): MaskEditorTarget {
  return {
    recordId,
    uploadId: null,
    versionId: request.versionId,
    src: request.src,
    width: request.width,
    height: request.height,
    hasAlpha: request.hasAlpha,
    maskRefs: [],
    maskAreas: request.maskAreas ?? [],
    refs: [],
    backdropRef: backdropRefOf({ recordId, versionId: request.versionId }),
    label: 'saved output',
    mode: request.mode ?? 'mask',
    destination: request.destination,
    source: request.source,
  }
}

function restoresStoredMasks(version: EditVersion, coverId: string | undefined): boolean {
  if (isNil(version.masks)) {
    return false
  }

  if (isMaskEditVersion(version)) {
    return true
  }

  return version.id === coverId && isNil(version.parentId)
}

function versionTargetOf(params: VersionTargetParams): MaskEditorTarget {
  const { recordId, version, versionNumber, coverId } = params
  const mode = params.request.mode ?? 'mask'

  // A Mask edit version restores its own stored mask and the record's original
  // cover restores masks stored before any edit. Clean up and tool results
  // start a new mask empty, whatever alpha the source carries.
  const maskRefs: string[] = []

  if (mode !== 'clean-up' && !isNil(version.masks) && restoresStoredMasks(version, coverId)) {
    for (const maskRef of version.masks) {
      maskRefs.push(mediaUrl(maskRef))
    }
  }

  let label = version.label

  if (!isNil(versionNumber)) {
    label = formatEditVersionLabel({ number: versionNumber, tool: version.label })
  }

  return {
    recordId,
    uploadId: null,
    versionId: version.id,
    src: mediaUrl(editCoverRef({ recordId, versionId: version.id })),
    width: version.width,
    height: version.height,
    hasAlpha: version.hasAlpha,
    maskRefs,
    maskAreas: params.maskAreas,
    refs: [],
    backdropRef: editCoverRef({ recordId, versionId: version.id }),
    label,
    mode,
    destination: params.request.destination,
    source: params.request.source,
  }
}

/**
 * Areas of the opened version. The record mask doc belongs to the record's own
 * masked cover, so a tool result opens with no inherited areas.
 */
function maskAreasForVersion(params: MaskAreasForVersionParams): MaskArea[] {
  const { version, coverId, request } = params

  const isOwnCover =
    version.id === coverId && (isMaskEditVersion(version) || isNil(version.parentId))

  if (!isOwnCover) {
    return []
  }

  return request.maskAreas ?? []
}

export function resolveTarget(params: ResolveTargetParams): MaskEditorTarget | null {
  const { request, stack } = params

  if (isNil(request)) {
    return null
  }

  const { recordId } = request

  if (isNil(recordId)) {
    return uploadTargetOf(request)
  }

  const version = versionForTarget(stack, request.versionId)

  if (!isNil(version)) {
    let versionNumber: number | null = null

    if (!isNil(stack)) {
      versionNumber = versionNumberFor(stack.versions, version.id)
    }

    const maskAreas = maskAreasForVersion({ version, coverId: stack?.coverId, request })

    return versionTargetOf({
      recordId,
      request,
      version,
      versionNumber,
      coverId: stack?.coverId,
      maskAreas,
    })
  }

  // A named version that is not in the stack opens with no masks from the
  // stack. Only an unnamed request falls back to the cover.
  if (!isNil(request.versionId)) {
    return savedOutputTargetOf(recordId, request)
  }

  return coverTargetOf({ recordId, request, stack }) ?? savedOutputTargetOf(recordId, request)
}

interface CoverTargetParams {
  recordId: string
  request: MaskEditorRequest
  stack: EditStack | null
}

function coverTargetOf(params: CoverTargetParams): MaskEditorTarget | null {
  const { recordId, request, stack } = params

  if (isNil(stack)) {
    return null
  }

  const version = versionById(stack.versions, stack.coverId)

  if (isNil(version) || version.status !== 'completed') {
    return null
  }

  const versionNumber = versionNumberFor(stack.versions, stack.coverId)

  const maskAreas = maskAreasForVersion({ version, coverId: stack.coverId, request })

  return versionTargetOf({
    recordId,
    request,
    version,
    versionNumber,
    coverId: stack.coverId,
    maskAreas,
  })
}

export function useMaskTarget(request: MaskEditorRequest | null): MaskTargetState {
  let key: string | null = null
  let fetcher: (() => Promise<EditStack>) | null = null

  if (!isNil(request) && !isNil(request.recordId)) {
    const recordId = request.recordId

    key = editStackKey(recordId)

    fetcher = () => {
      return getEditStack(recordId)
    }
  }

  const { data, isLoading, mutate } = useSWR<EditStack>(key, fetcher, {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  })

  // The area loader cancels its in-flight image loads when its target changes,
  // so a new identity on every render would drop the restored areas.
  const stack = useMemo(() => {
    const parsed = EditStackSchema.safeParse(data)

    if (!parsed.success) {
      return null
    }

    return parsed.data
  }, [data])

  const target = useMemo(() => {
    return resolveTarget({ request, stack })
  }, [request, stack])

  const size = useMemo(() => {
    if (isNil(target)) {
      return null
    }

    return { width: target.width, height: target.height }
  }, [target])

  return {
    target,
    size,
    versions: stack?.versions ?? [],
    isLoading,
    mutate,
  }
}
