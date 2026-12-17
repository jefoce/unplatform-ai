'use client'

import useSWR from 'swr'

import type { RecordKind } from '@/core/feed/grid-item'
import type { ToolAvailabilityEntry, ToolRole } from '@/core/tools/tool-types'
import { CLEAN_UP_ENGINES_KEY, toolsAvailableKey } from '@/lib/api/swr-keys'
import { availableTools, cleanUpEngines } from '@/lib/api/tools'

import { sortToolSources } from './tool-sources'

export interface ToolSources {
  isLoading: boolean
  upscaleSources: ToolAvailabilityEntry[]
  mattingSources: ToolAvailabilityEntry[]
  segmentSources: ToolAvailabilityEntry[]
  restoreSources: ToolAvailabilityEntry[]
  blurSources: ToolAvailabilityEntry[]
  smoothSources: ToolAvailabilityEntry[]
  depthSources: ToolAvailabilityEntry[]
  cleanUpSources: ToolAvailabilityEntry[]
}

interface ToolRoles {
  upscale: ToolRole
  matting: ToolRole
  restore: ToolRole
  depth: ToolRole
}

function rolesFor(kind: RecordKind): ToolRoles {
  if (kind === 'video') {
    return {
      upscale: 'upscale_video',
      matting: 'remove_background_video',
      restore: 'restore_video',
      depth: 'depth_map_video',
    }
  }

  return {
    upscale: 'upscale',
    matting: 'remove_background',
    restore: 'restore',
    depth: 'depth_map',
  }
}

function sourcesForRole(entries: ToolAvailabilityEntry[], role: ToolRole): ToolAvailabilityEntry[] {
  return sortToolSources(
    entries.filter((entry) => {
      return entry.role === role
    }),
  )
}

/**
 * Every stage tool catalog from one role-less availability request.
 */
export function useToolSources(kind: RecordKind): ToolSources {
  const roles = rolesFor(kind)

  const { data, isLoading } = useSWR(toolsAvailableKey({}), () => {
    return availableTools({})
  })

  const { data: cleanUpData } = useSWR(CLEAN_UP_ENGINES_KEY, cleanUpEngines)

  const entries = data ?? []

  return {
    isLoading,
    upscaleSources: sourcesForRole(entries, roles.upscale),
    mattingSources: sourcesForRole(entries, roles.matting),
    segmentSources: sourcesForRole(entries, 'segment'),
    restoreSources: sourcesForRole(entries, roles.restore),
    blurSources: sourcesForRole(entries, 'blur_background'),
    smoothSources: sourcesForRole(entries, 'smooth_motion'),
    depthSources: sourcesForRole(entries, roles.depth),
    cleanUpSources: sortToolSources(cleanUpData ?? []),
  }
}
