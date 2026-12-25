'use client'

import { isNil } from 'lodash-es'
import useSWR from 'swr'

import type { GenerationListResult } from '@/core/api/video'
import { EDIT_VERSION_TOOL_ID } from '@/core/edits/edit-stack-types'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { generationRecordKey } from '@/lib/api/swr-keys'
import { fetcher } from '@/lib/fetcher'

/** True for a version a video model made from another version. */
export function isVideoEditVersion(version: EditVersion | null): boolean {
  return version?.toolId === EDIT_VERSION_TOOL_ID
}

/** Run behind an edited version, with its own prompt, model and price. */
interface EditVersionRecord {
  record: GenerationRecord | null

  /**
   * True while the run of an edited version is loading, or when it is gone. The details of
   * the item itself belong to another prompt and model then, so nothing may read them.
   */
  isUnknown: boolean
}

/** Run behind the version on show. Known and empty for a version no edit made. */
export function useEditVersionRecord(version: EditVersion | null): EditVersionRecord {
  const generationId = version?.generationId
  let key: string | null = null

  if (isVideoEditVersion(version) && !isNil(generationId)) {
    key = generationRecordKey(generationId)
  }

  const { data } = useSWR<GenerationListResult>(key, fetcher, { revalidateOnFocus: false })

  const record = data?.items[0] ?? null

  return { record, isUnknown: isVideoEditVersion(version) && isNil(record) }
}
