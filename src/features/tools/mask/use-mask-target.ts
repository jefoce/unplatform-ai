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
  recordId: string
  versionId: string | null
  src: string
  width: number
  height: number
  maskSrc: string | null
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

  const version = stack?.versions.find((entry) => {
    return entry.id === request.versionId
  })

  const versionNumber = stack?.versions.findIndex((entry) => {
    return entry.id === request.versionId
  })

  if (isNil(version)) {
    return {
      recordId: request.recordId,
      versionId: request.versionId,
      src: request.src,
      width: request.width,
      height: request.height,
      maskSrc: null,
      label: 'saved output',
    }
  }

  const maskRef = version.masks?.at(0)
  let maskSrc: string | null = null

  if (!isNil(maskRef)) {
    maskSrc = mediaUrl(maskRef)
  }

  let label = version.label

  if (!isNil(versionNumber) && versionNumber >= 0) {
    label = formatEditVersionLabel({ number: versionNumber + 1, tool: version.label })
  }

  return {
    recordId: request.recordId,
    versionId: version.id,
    src: mediaUrl(editCoverRef({ recordId: request.recordId, versionId: version.id })),
    width: version.width,
    height: version.height,
    maskSrc,
    label,
  }
}

export function useMaskTarget(request: MaskEditorRequest | null): MaskTargetState {
  let key: string | null = null
  let fetcher: (() => Promise<EditStack>) | null = null

  if (!isNil(request)) {
    key = editStackKey(request.recordId)

    fetcher = () => {
      return getEditStack(request.recordId)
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
