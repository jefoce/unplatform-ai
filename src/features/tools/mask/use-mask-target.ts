import { isNil } from 'lodash-es'
import useSWR from 'swr'

import { editCoverRef, formatEditVersionLabel } from '@/core/edits/edit-stack-types'
import { type EditStack, EditStackSchema, type EditVersion } from '@/core/schemas/edit-stack'
import { getEditStack } from '@/lib/api/edits'
import { mediaUrl } from '@/lib/api/media-urls'
import { editStackKey } from '@/lib/api/swr-keys'

import type { MaskEditorRequest } from './mask-editor-store'
import type { MaskHistorySize } from './use-mask-history'

interface MaskSize {
  width: number
  height: number
}

export interface MaskEditorTarget {
  recordId: string | null
  uploadId: string | null
  versionId: string | null
  src: string
  width: number
  height: number
  maskRefs: string[]
  label: string
}

export interface MaskTargetState {
  target: MaskEditorTarget | null
  size: MaskHistorySize | null
  versions: EditVersion[]
  isLoading: boolean
  mutate: () => Promise<EditStack | undefined>
}

interface ResolveTargetParams {
  request: MaskEditorRequest | null
  stack: EditStack | null
}

function resolveTarget(params: ResolveTargetParams): MaskEditorTarget | null {
  const { request, stack } = params

  if (isNil(request)) {
    return null
  }

  if (isNil(request.recordId)) {
    return {
      recordId: null,
      uploadId: request.uploadId,
      versionId: null,
      src: request.src,
      width: request.width,
      height: request.height,
      maskRefs: request.maskRefs ?? [],
      label: 'mask primary',
    }
  }

  const recordId = request.recordId

  const version = stack?.versions.find((entry) => {
    return entry.id === request.versionId
  })

  const versionNumber = stack?.versions.findIndex((entry) => {
    return entry.id === request.versionId
  })

  if (isNil(version)) {
    return {
      recordId,
      uploadId: null,
      versionId: request.versionId,
      src: request.src,
      width: request.width,
      height: request.height,
      maskRefs: [],
      label: 'saved output',
    }
  }

  const maskRefs = (version.masks ?? []).map((maskRef) => {
    return mediaUrl(maskRef)
  })

  let label = version.label

  if (!isNil(versionNumber) && versionNumber >= 0) {
    label = formatEditVersionLabel({ number: versionNumber + 1, tool: version.label })
  }

  return {
    recordId,
    uploadId: null,
    versionId: version.id,
    src: mediaUrl(editCoverRef({ recordId, versionId: version.id })),
    width: version.width,
    height: version.height,
    maskRefs,
    label,
  }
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

  const parsed = EditStackSchema.safeParse(data)
  const stack = parsed.success ? parsed.data : null
  const target = resolveTarget({ request, stack })
  let size: MaskSize | null = null

  if (!isNil(target)) {
    size = { width: target.width, height: target.height }
  }

  return {
    target,
    size,
    versions: stack?.versions ?? [],
    isLoading,
    mutate,
  }
}
