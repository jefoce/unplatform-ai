'use client'

import useSWR from 'swr'

import { type EditStack, EditStackSchema } from '@/core/schemas/edit-stack'
import { getEditStack } from '@/lib/api/edits'
import { editStackKey } from '@/lib/api/swr-keys'

interface EditStackState {
  stack: EditStack | null
  isLoading: boolean
  mutate: () => Promise<EditStack | undefined>
}

/**
 * One record's version stack, fetched once per details panel.
 * Pass `isEnabled` false to defer the request until it is needed.
 */
export function useEditStack(recordId: string, isEnabled = true): EditStackState {
  let key: string | null = null

  if (isEnabled) {
    key = editStackKey(recordId)
  }

  const { data, isLoading, mutate } = useSWR<EditStack>(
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
  const stack = parsed.success ? parsed.data : null

  return { stack, isLoading, mutate }
}
