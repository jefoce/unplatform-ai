'use client'

import { useCallback, useState } from 'react'
import { useSWRConfig } from 'swr'

import { messageOf } from '@/core/errors'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import { getEditStack, setEditVersionEdge } from '@/lib/api/edits'
import { editStackKey } from '@/lib/api/swr-keys'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'

interface ApplyEdgeParams {
  recordId: string
  versionId: string
  edge: ToolEdgeMode
}

export interface MattingEdgeState {
  edge: ToolEdgeMode
  stamp: number
  setEdge: (edge: ToolEdgeMode) => void
  applyEdge: (params: ApplyEdgeParams) => Promise<void>
  refreshRecord: (recordId: string) => Promise<string | null>
  resetEdge: () => void
}

/**
 * Edge choice plus the no-model recompose call for an existing version.
 */
export function useMattingEdge(): MattingEdgeState {
  const [edge, setEdge] = useState<ToolEdgeMode>('soft')
  const [stamp, setStamp] = useState(0)
  const { mutate } = useSWRConfig()

  const resetEdge = useCallback(() => {
    setStamp(0)
  }, [])

  const refreshRecord = useCallback(
    async (recordId: string): Promise<string | null> => {
      await refreshImages()
      await mutate(editStackKey(recordId))

      const stack = await getEditStack(recordId)

      return stack.coverId
    },
    [mutate],
  )

  const applyEdge = useCallback(
    async (params: ApplyEdgeParams) => {
      const { recordId, versionId, edge: nextEdge } = params

      setEdge(nextEdge)

      try {
        await setEditVersionEdge({ recordId, versionId, edge: nextEdge })
        await refreshRecord(recordId)
        setStamp(Date.now())
      } catch (error) {
        toastError(messageOf(error, 'Edge change failed'))
      }
    },
    [refreshRecord],
  )

  return { edge, stamp, setEdge, applyEdge, refreshRecord, resetEdge }
}
