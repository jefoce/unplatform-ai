'use client'

import { useEffect } from 'react'
import { isEmpty, isNil } from 'lodash-es'
import useSWR from 'swr'

import { type EditStack, EditStackSchema } from '@/core/schemas/edit-stack'
import { rememberEditVersions } from '@/features/shared/history-version-store'
import { getEditStack } from '@/lib/api/edits'
import { editStackKey } from '@/lib/api/swr-keys'

interface UseSelectedEditVersionsParams {
  recordIds: readonly string[]
}

async function loadStacks(recordIds: readonly string[]): Promise<EditStack[]> {
  const stacks = await Promise.all(
    recordIds.map((recordId) => {
      return getEditStack(recordId)
    }),
  )

  return stacks.flatMap((stack) => {
    const parsed = EditStackSchema.safeParse(stack)

    if (!parsed.success) {
      return []
    }

    return [parsed.data]
  })
}

/**
 * Loads one stack per selected record so the upscale panel can size each item.
 * A selection without a details panel never fills the remembered versions.
 */
export function useSelectedEditVersions(params: UseSelectedEditVersionsParams): void {
  const { recordIds } = params

  let key: string[] | null = null

  if (!isEmpty(recordIds)) {
    key = recordIds.map(editStackKey)
  }

  const { data } = useSWR<EditStack[]>(
    key,
    () => {
      return loadStacks(recordIds)
    },
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    },
  )

  useEffect(() => {
    if (isNil(data)) {
      return
    }

    for (const stack of data) {
      rememberEditVersions(stack.recordId, stack.versions)
    }
  }, [data])
}
