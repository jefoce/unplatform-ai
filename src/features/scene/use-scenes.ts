'use client'

import useSWR, { mutate } from 'swr'

import type { SceneItem, SceneListResult } from '@/core/api/scenes'
import { fetchScenes } from '@/lib/api/scenes'
import { SCENES_KEY } from '@/lib/api/swr-keys'

interface ScenesState {
  scenes: SceneItem[]
  isLoading: boolean
  error: unknown
}

const NONE: SceneItem[] = []

/** The 3D history, newest first. */
export function useScenes(): ScenesState {
  const { data, isLoading, error } = useSWR<SceneListResult, unknown>(SCENES_KEY, fetchScenes)

  return { scenes: data?.items ?? NONE, isLoading, error }
}

export async function refreshScenes(): Promise<void> {
  await mutate(SCENES_KEY)
}
