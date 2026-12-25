'use client'

import { isOneOf } from '@/core/guards'
import { SCENE_MODES } from '@/core/scene/clip'
import { FilterChoice } from '@/features/history/filters/FilterChoice'
import { FilterForm } from '@/features/history/filters/FilterForm'

import { useSceneViewStore } from './scene-view-store'

const KINDS = [
  { value: 'all', label: 'All' },
  { value: 'clip', label: 'Animated' },
  { value: 'still', label: 'One shot' },
]

/** Filter fields of the 3D tab. */
export function SceneFilterForm() {
  const filters = useSceneViewStore((state) => {
    return state.filters
  })

  const setFilters = useSceneViewStore((state) => {
    return state.setFilters
  })

  const resetFilters = useSceneViewStore((state) => {
    return state.resetFilters
  })

  const handleKind = (value: string) => {
    if (isOneOf(SCENE_MODES, value)) {
      setFilters({ mode: value })
    } else {
      setFilters({ mode: undefined })
    }
  }

  return (
    <FilterForm
      filters={filters}
      setFilters={setFilters}
      resetFilters={resetFilters}
      favoriteLabel="Liked only"
      searchLabel="Search names"
      searchHint="Search names"
    >
      <FilterChoice
        label="Kind"
        value={filters.mode ?? 'all'}
        options={KINDS}
        onChange={handleKind}
      />
    </FilterForm>
  )
}
