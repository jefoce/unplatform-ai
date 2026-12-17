'use client'

import useSWR from 'swr'

import { type EditStack, EditStackSchema } from '@/core/schemas/edit-stack'
import { getEditStack } from '@/lib/api/edits'
import { editStackKey } from '@/lib/api/swr-keys'

/**
 * One record version stack, fetched only when a chip is shown.
 */
export function useRecordVersions(recordId: string, isEnabled: boolean): EditStack | null {
  let key: string | null = null

  if (isEnabled) {
    key = editStackKey(recordId)
  }

  const { data } = useSWR<EditStack>(
    key,
    () => {
      return getEditStack(recordId)
    },
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    },
  )

  const parsed = EditStackSchema.safeParse(data)

  if (!parsed.success) {
    return null
  }

  return parsed.data
}
