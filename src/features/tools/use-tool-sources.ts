'use client'

import useSWR from 'swr'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { toolsAvailableKey } from '@/lib/api/swr-keys'
import { availableTools } from '@/lib/api/tools'

export interface ToolSources {
  upscaleSources: ToolAvailabilityEntry[]
  mattingSources: ToolAvailabilityEntry[]
}

async function loadSources(
  role: 'upscale' | 'remove_background',
): Promise<ToolAvailabilityEntry[]> {
  return availableTools({ role, kind: 'image' })
}

/**
 * Both stage tool catalogs, from the same availability endpoint.
 */
export function useToolSources(): ToolSources {
  const { data: upscaleSources } = useSWR(
    toolsAvailableKey({ role: 'upscale', kind: 'image' }),
    () => {
      return loadSources('upscale')
    },
  )

  const { data: mattingSources } = useSWR(
    toolsAvailableKey({ role: 'remove_background', kind: 'image' }),
    () => {
      return loadSources('remove_background')
    },
  )

  return {
    upscaleSources: upscaleSources ?? [],
    mattingSources: mattingSources ?? [],
  }
}
