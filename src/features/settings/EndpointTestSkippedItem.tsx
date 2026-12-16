'use client'

import { isEmpty } from 'lodash-es'

import type { UpaiSkippedModel } from '@/core/protocol/upai'

import { EndpointSkippedModels } from './EndpointSkippedModels'

interface EndpointTestSkippedItemProps {
  skipped: readonly UpaiSkippedModel[]
}

/** List row for the skipped model summary in an endpoint test result. */
export function EndpointTestSkippedItem(props: EndpointTestSkippedItemProps) {
  const { skipped } = props

  if (isEmpty(skipped)) {
    return null
  }

  return (
    <li>
      <EndpointSkippedModels skipped={skipped} />
    </li>
  )
}
