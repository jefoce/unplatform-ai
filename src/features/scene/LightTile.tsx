'use client'

import { useMemo } from 'react'

import type { LightId, LightPreset } from '@/core/scene/scene-looks'

import { SceneTile } from './SceneTile'
import type { PictureSource } from './thumbnails'

interface LightTileProps {
  id: LightId
  preset: LightPreset
  isActive: boolean
  onPick: (id: LightId) => void
}

export function LightTile(props: LightTileProps) {
  const { id, preset, isActive } = props

  const source = useMemo((): PictureSource => {
    return { kind: 'light', light: id }
  }, [id])

  const handlePick = () => {
    props.onPick(id)
  }

  return (
    <SceneTile
      title={preset.title}
      pictureId={`light:${id}`}
      source={source}
      isActive={isActive}
      onPick={handlePick}
    />
  )
}
