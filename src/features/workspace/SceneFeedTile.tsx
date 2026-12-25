'use client'

import { Clapperboard, Copy, Film, Heart, ImagePlus, Pencil, Trash2 } from 'lucide-react'
import { DropdownMenu as DropdownMenuPrimitive } from 'radix-ui'

import type { SceneItem } from '@/core/api/scenes'
import type { CardAction } from '@/features/history/actions/card-action'
import { HOVER_REVEAL_CLASSES } from '@/features/history/actions/card-action-styles'
import { fitCompactActions, isCompactCardHeight } from '@/features/history/actions/card-actions-fit'
import { CardActions } from '@/features/history/actions/CardActions'
import { FavoriteBadge } from '@/features/history/actions/FavoriteBadge'
import { MenuTrigger } from '@/features/history/actions/MenuTrigger'
import { type MenuEntry, MoreMenuContent } from '@/features/history/actions/MoreMenuContent'
import { CardVignette } from '@/features/history/list/CardVignette'
import { SceneCard } from '@/features/scene/SceneCard'
import { SceneCardActions, type SceneCardActs } from '@/features/scene/SceneCardActions'

interface SceneFeedTileProps {
  scene: SceneItem
  height: number
}

function actionsOf(scene: SceneItem, acts: SceneCardActs): CardAction[] {
  const favoriteLabel = scene.favorite ? 'Liked' : 'Like'

  return [
    {
      key: 'favorite',
      label: favoriteLabel,
      icon: Heart,
      onSelect: acts.onFavorite,
      isActive: scene.favorite,
    },
    { key: 'video', label: 'Use in a video', icon: Film, onSelect: acts.onVideo },
    { key: 'image', label: 'Use in an image', icon: ImagePlus, onSelect: acts.onImage },
  ]
}

function menuOf(acts: SceneCardActs): MenuEntry[] {
  return [
    {
      key: 'edit',
      label: 'Edit',
      icon: <Pencil size={14} aria-hidden />,
      onSelect: acts.onEdit,
    },
    {
      key: 'video',
      label: 'Use in a video',
      icon: <Film size={14} aria-hidden />,
      onSelect: acts.onVideo,
    },
    {
      key: 'image',
      label: 'Use in an image',
      icon: <ImagePlus size={14} aria-hidden />,
      onSelect: acts.onImage,
    },
    {
      key: 'timeline',
      label: 'Add to Timeline',
      icon: <Clapperboard size={14} aria-hidden />,
      onSelect: acts.onTimeline,
    },
    {
      key: 'copy',
      label: 'Make a copy',
      icon: <Copy size={14} aria-hidden />,
      onSelect: acts.onCopy,
    },
    { key: 'line', separator: true },
    {
      key: 'delete',
      label: 'Delete',
      icon: <Trash2 size={14} aria-hidden />,
      onSelect: acts.onDelete,
      isDestructive: true,
    },
  ]
}

/** A scene with the shade, buttons, heart and menu of an Image tile. */
export function SceneFeedTile(props: SceneFeedTileProps) {
  const { scene, height } = props
  const isCompact = isCompactCardHeight(height)

  const renderChrome = (acts: SceneCardActs) => {
    let actions = actionsOf(scene, acts)

    if (isCompact) {
      actions = fitCompactActions({ actions, height })
    }

    return (
      <>
        <CardVignette scope="card" />
        {scene.favorite && (
          <FavoriteBadge isFavorite onToggle={acts.onFavorite} isCompact={isCompact} />
        )}
        <CardActions
          actions={actions}
          menu={
            <DropdownMenuPrimitive.Root>
              <MenuTrigger className={HOVER_REVEAL_CLASSES} isCompact={isCompact} />
              <MoreMenuContent entries={menuOf(acts)} />
            </DropdownMenuPrimitive.Root>
          }
          className="top-3 z-20"
          isCompact={isCompact}
        />
      </>
    )
  }

  return (
    <SceneCard scene={scene}>
      <SceneCardActions scene={scene} render={renderChrome} />
    </SceneCard>
  )
}
