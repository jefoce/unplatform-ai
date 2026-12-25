'use client'

import { useMemo } from 'react'

import type { LibraryItem } from '@/core/scene/shapes'

import { addItem } from './scene-actions'
import { SceneTile } from './SceneTile'
import type { StageEditor } from './stage-editor'
import type { PictureSource } from './thumbnails'

interface LibraryTileProps {
  item: LibraryItem
  editor: StageEditor | null
}

/** Adds the object to the middle of the view. */
export function LibraryTile(props: LibraryTileProps) {
  const { item, editor } = props

  const source = useMemo((): PictureSource => {
    return { kind: 'item', itemId: item.id }
  }, [item.id])

  const handleAdd = () => {
    addItem(item.id, editor?.view.center() ?? [0, 0, 0])
  }

  return (
    <SceneTile
      title={item.title}
      pictureId={`item:${item.id}`}
      source={source}
      onPick={handleAdd}
    />
  )
}
