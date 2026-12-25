'use client'

import { type ChangeEvent, useState } from 'react'
import { isEmpty } from 'lodash-es'

import { LIBRARY } from '@/core/scene/library'
import { SearchInput } from '@/ui/form/SearchInput'

import { useStageEditor } from './editor-context'
import { LibraryTile } from './LibraryTile'
import { PanelSection } from './PanelSection'
import { SceneTiles } from './SceneTiles'

/** Starter scenes first, then every object by group. */
export function AddPanel() {
  const [search, setSearch] = useState('')
  const editor = useStageEditor()
  const text = search.trim().toLowerCase()

  const handleSearch = (event: ChangeEvent<HTMLInputElement>) => {
    setSearch(event.target.value)
  }

  const groups = LIBRARY.map((group) => {
    return {
      ...group,
      items: group.items.filter((item) => {
        return `${item.title} ${group.title}`.toLowerCase().includes(text)
      }),
    }
  }).filter((group) => {
    return !isEmpty(group.items)
  })

  return (
    <>
      <div className="border-b border-line p-3">
        <SearchInput
          value={search}
          onChange={handleSearch}
          placeholder="Search objects"
          aria-label="Search objects"
        />
      </div>
      {isEmpty(text) && <SceneTiles />}
      {groups.map((group) => {
        return (
          <PanelSection key={group.id} title={group.title}>
            {group.items.map((item) => {
              return <LibraryTile key={item.id} item={item} editor={editor} />
            })}
          </PanelSection>
        )
      })}
      {isEmpty(groups) && <p className="p-3 text-xs text-fg-2">Nothing found for “{search}”</p>}
    </>
  )
}
