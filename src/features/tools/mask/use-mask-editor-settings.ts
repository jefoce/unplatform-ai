'use client'

import { useState } from 'react'
import { clamp, isNil } from 'lodash-es'

import { MASK_BRUSH_MAX_RADIUS_PX, MASK_BRUSH_MIN_RADIUS_PX } from '@/core/constants'

import { DEFAULT_HARDNESS, DEFAULT_RADIUS_PX } from './mask-editor-state'
import { type MaskEditorRequest, useMaskEditorStore } from './mask-editor-store'

export interface MaskEditorSettings {
  radius: number
  hardness: number
  onRadiusChange: (radius: number) => void
  onHardnessChange: (hardness: number) => void
  onSelectVersion: (versionId: string) => void
}

export function useMaskEditorSettings(request: MaskEditorRequest | null): MaskEditorSettings {
  const [radius, setRadius] = useState(DEFAULT_RADIUS_PX)
  const [hardness, setHardness] = useState(DEFAULT_HARDNESS)

  const onRadiusChange = (nextRadius: number) => {
    setRadius(clamp(nextRadius, MASK_BRUSH_MIN_RADIUS_PX, MASK_BRUSH_MAX_RADIUS_PX))
  }

  const onHardnessChange = (nextHardness: number) => {
    setHardness(clamp(nextHardness, 0, 1))
  }

  const onSelectVersion = (versionId: string) => {
    if (!isNil(request)) {
      useMaskEditorStore.getState().open({ ...request, versionId })
    }
  }

  return { radius, hardness, onRadiusChange, onHardnessChange, onSelectVersion }
}
