'use client'

import { isEmpty } from 'lodash-es'

import type { UpaiSkippedModel } from '@/core/protocol/upai'

interface EndpointSkippedModelsProps {
  skipped: readonly UpaiSkippedModel[]
}

/** Count of models a schema dropped, with each reason in the hover title. */
export function EndpointSkippedModels(props: EndpointSkippedModelsProps) {
  const { skipped } = props

  if (isEmpty(skipped)) {
    return null
  }

  const label = skipped.length === 1 ? '1 model skipped' : `${skipped.length} models skipped`

  const reason = skipped
    .map((item) => {
      return `${item.id}: ${item.reason}`
    })
    .join('\n')

  return (
    <span data-endpoint-skipped="" title={reason} className="block text-xs text-amber">
      {label}
    </span>
  )
}
