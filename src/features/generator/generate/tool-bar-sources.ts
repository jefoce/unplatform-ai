import type { ToolKind } from '@/core/tools/tool-kind'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { ToolSources } from '@/features/tools/use-tool-sources'

export function isModelShown(toolKind: ToolKind, count: number): boolean {
  if (toolKind === 'blur_background') {
    return false
  }

  return count > 0
}

export function sourcesForTool(sources: ToolSources, toolKind: ToolKind): ToolAvailabilityEntry[] {
  if (toolKind === 'upscale') {
    return sources.upscaleSources
  }

  if (toolKind === 'remove_background') {
    return sources.mattingSources
  }

  if (toolKind === 'restore') {
    return sources.restoreSources
  }

  if (toolKind === 'blur_background') {
    return sources.blurSources
  }

  if (toolKind === 'smooth_motion') {
    return sources.smoothSources
  }

  if (toolKind === 'depth_map') {
    return sources.depthSources
  }

  if (toolKind === 'clean_up') {
    return sources.cleanUpSources
  }

  return []
}
