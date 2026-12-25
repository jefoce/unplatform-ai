'use client'

import { create } from 'zustand'

import type { ClipFormat, SceneMode } from '@/core/scene/clip'
import type { SceneSettings } from '@/core/scene/scene-settings'
import type { SceneRecord } from '@/core/schemas/scene-record'

/** Where the result goes: only the 3D history, or also into a prompt or onto the timeline. */
export type ScenePurpose = 'library' | 'video' | 'image' | 'timeline'

/** Chosen before the builder opens. */
export interface NewSceneSetup {
  format: ClipFormat
  templateId: string
}

interface NewScene {
  kind: 'new'
  mode: SceneMode
  setup?: NewSceneSetup
}

interface SavedScene {
  kind: 'record'
  scene: SceneRecord

  /** Opens at this moment and exactly as saved, for a run that used the card. */
  at?: number
}

/** Settings saved with a generation whose scene was changed or deleted since. */
interface OldSettings {
  kind: 'settings'
  settings: SceneSettings
}

export type SceneSource = NewScene | SavedScene | OldSettings

export interface SceneRequest {
  purpose: ScenePurpose
  source: SceneSource
}

interface SceneBuilderStore {
  request: SceneRequest | null
  open: (request: SceneRequest) => void
  close: () => void
}

/** Lets any tab open the scene builder without importing it. */
export const useSceneBuilderStore = create<SceneBuilderStore>((set) => {
  return {
    request: null,
    open: (request) => {
      set({ request })
    },
    close: () => {
      set({ request: null })
    },
  }
})
