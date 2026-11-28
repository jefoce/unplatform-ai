'use client'

import useSWR from 'swr'

import type { RecordKind } from '@/core/feed/grid-item'
import type { ToolAvailabilityEntry, ToolRole } from '@/core/tools/tool-types'
import { toolsAvailableKey } from '@/lib/api/swr-keys'
import { availableTools } from '@/lib/api/tools'

import { sortToolSources } from './tool-sources'

export interface ToolSources {
  upscaleSources: ToolAvailabilityEntry[]
  isUpscaleLoading: boolean
  mattingSources: ToolAvailabilityEntry[]
  segmentSources: ToolAvailabilityEntry[]
  restoreSources: ToolAvailabilityEntry[]
  blurSources: ToolAvailabilityEntry[]
  smoothSources: ToolAvailabilityEntry[]
}

interface ToolRoles {
  upscale: ToolRole
  matting: ToolRole
}

function rolesFor(kind: RecordKind): ToolRoles {
  if (kind === 'video') {
    return { upscale: 'upscale_video', matting: 'remove_background_video' }
  }

  return { upscale: 'upscale', matting: 'remove_background' }
}

interface LoadSourcesParams {
  role: ToolRole
  kind: RecordKind
}

async function loadSources(params: LoadSourcesParams): Promise<ToolAvailabilityEntry[]> {
  return availableTools({ role: params.role, kind: params.kind })
}

/**
 * Every stage tool catalog, from the same availability endpoint.
 */
export function useToolSources(kind: RecordKind): ToolSources {
  const roles = rolesFor(kind)

  const { data: upscaleSources, isLoading: isUpscaleLoading } = useSWR(
    toolsAvailableKey({ role: roles.upscale, kind }),
    () => {
      return loadSources({ role: roles.upscale, kind })
    },
  )

  const { data: mattingSources } = useSWR(toolsAvailableKey({ role: roles.matting, kind }), () => {
    return loadSources({ role: roles.matting, kind })
  })

  const { data: segmentSources } = useSWR(
    toolsAvailableKey({ role: 'segment', kind: 'image' }),
    () => {
      return loadSources({ role: 'segment', kind: 'image' })
    },
  )

  const { data: restoreSources } = useSWR(
    toolsAvailableKey({ role: 'restore', kind: 'image' }),
    () => {
      return loadSources({ role: 'restore', kind: 'image' })
    },
  )

  const { data: blurSources } = useSWR(toolsAvailableKey({ role: 'blur_background', kind }), () => {
    return loadSources({ role: 'blur_background', kind })
  })

  const { data: smoothSources } = useSWR(toolsAvailableKey({ role: 'smooth_motion', kind }), () => {
    return loadSources({ role: 'smooth_motion', kind })
  })

  return {
    upscaleSources: sortToolSources(upscaleSources ?? []),
    isUpscaleLoading,
    mattingSources: sortToolSources(mattingSources ?? []),
    segmentSources: sortToolSources(segmentSources ?? []),
    restoreSources: sortToolSources(restoreSources ?? []),
    blurSources: sortToolSources(blurSources ?? []),
    smoothSources: sortToolSources(smoothSources ?? []),
  }
}
