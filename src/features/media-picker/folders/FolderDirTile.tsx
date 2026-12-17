'use client'

import { Folder } from 'lucide-react'

import type { FolderDir } from '@/core/api/folders'

interface FolderDirTileProps {
  dir: FolderDir
  onNavigate: (rel: string) => void
}

/**
 * Directory tile in the folder grid.
 */
export function FolderDirTile(props: FolderDirTileProps) {
  const { dir } = props

  const handleSelect = () => {
    props.onNavigate(dir.rel)
  }

  return (
    <button
      type="button"
      onClick={handleSelect}
      className="flex aspect-square flex-col items-center justify-center gap-2 rounded-control border border-line glass-control px-2 text-fg-2 transition hover:bg-hover-strong"
    >
      <Folder className="size-6" aria-hidden />
      <span className="max-w-full truncate text-xs text-fg">{dir.name}</span>
    </button>
  )
}
