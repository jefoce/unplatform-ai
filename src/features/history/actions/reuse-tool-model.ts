'use client'

import { isNil } from 'lodash-es'

import type { MediaKind } from '@/core/media/media-types'
import { toolKindForRole } from '@/core/tools/tool-catalog'
import { toolPresetIdOf } from '@/core/tools/tool-preset'
import { focusGenerator } from '@/features/generator/focus-generator'
import { useVideoToolModeStore } from '@/features/generator/panel/video-tool-mode-store'
import { useToolModeStore } from '@/features/image-generator/tool-mode-store'
import { availableTools } from '@/lib/api/tools'

interface OpenToolForModelParams {
  presetId: string
  kind: MediaKind
}

function toolModeStore(kind: MediaKind) {
  if (kind === 'image') {
    return useToolModeStore.getState()
  }

  return useVideoToolModeStore.getState()
}

/**
 * Opens the tool that owns a record's tool model, with that engine selected.
 * Returns false when the preset id is a normal generation model.
 */
export async function openToolForModel(params: OpenToolForModelParams): Promise<boolean> {
  const { presetId, kind } = params
  const entries = await availableTools({ kind })

  const entry = entries.find((candidate) => {
    return toolPresetIdOf(candidate) === presetId
  })

  if (isNil(entry)) {
    return false
  }

  const tool = toolKindForRole(entry.role)

  if (isNil(tool)) {
    return false
  }

  const store = toolModeStore(kind)

  store.enter(tool)
  store.setSource(entry)
  focusGenerator()

  return true
}
