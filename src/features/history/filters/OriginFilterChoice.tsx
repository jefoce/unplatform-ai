'use client'

import type { HistoryFacets } from '@/core/history-facets'
import type { OriginFilter } from '@/core/types'

import { useHistoryViewStore } from '../list/view-store'
import { FilterChoice, type FilterOption } from './FilterChoice'

const ORIGIN_OPTIONS: readonly FilterOption<OriginFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'tools', label: 'Tools' },
]

interface OriginFilterChoiceProps {
  facets: HistoryFacets | undefined
}

/**
 * Tools origin row, shown only when a tool record exists.
 */
export function OriginFilterChoice(props: OriginFilterChoiceProps) {
  const { facets } = props

  const origin = useHistoryViewStore((state) => {
    return state.filters.origin
  })

  const setFilters = useHistoryViewStore((state) => {
    return state.setFilters
  })

  const isToolOrigin = origin === 'tools'
  const hasTools = isToolOrigin || (facets?.origins.includes('tools') ?? false)

  if (!hasTools) {
    return null
  }

  const handleOriginChange = (next: OriginFilter) => {
    setFilters({ origin: next })
  }

  return (
    <FilterChoice
      label="Origin"
      value={origin ?? 'all'}
      options={ORIGIN_OPTIONS}
      onChange={handleOriginChange}
    />
  )
}
