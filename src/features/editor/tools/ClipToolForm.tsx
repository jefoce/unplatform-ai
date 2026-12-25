'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'

import { TOOL_CATALOG, toolKindsForMedia } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'
import { toolDefaultInputs } from '@/core/tools/tool-option-specs'
import type { ToolSettingsPlace } from '@/features/generator/panel/use-video-tool-settings'
import { VideoToolAction } from '@/features/generator/panel/VideoToolAction'
import { VideoToolSettings } from '@/features/generator/panel/VideoToolSettings'

import { SplitSection } from '../local-models/SplitSection'
import { PanelSection } from '../panel/PanelSection'
import { useClipToolModeStore } from './clip-tool-store'
import { ClipToolProgress } from './ClipToolProgress'
import { ClipToolTile } from './ClipToolTile'
import { runClipTool, type ToolClip, type ToolClipKind } from './run-clip-tool'
import { useClipRun } from './use-clip-run'

const PLACES = {
  video: { media: 'video', useStore: useClipToolModeStore },
  image: { media: 'image', useStore: useClipToolModeStore },
} satisfies Record<ToolClipKind, ToolSettingsPlace>

/** Clean up and Mask are painted by hand on their own stage, so they have no inputs to run with. */
function clipTools(kind: ToolClipKind): ToolKind[] {
  return toolKindsForMedia(kind).filter((tool) => {
    return !isNil(toolDefaultInputs(tool))
  })
}

/** A video keeps no transparency, so there the subject comes on a green screen. */
function toolText(clip: ToolClipKind, tool: ToolKind): string {
  if (clip === 'video' && tool === 'remove_background') {
    return 'Puts the subject on green. Effects and adjustments of the clip change the green too'
  }

  return TOOL_CATALOG[tool].description
}

/** The tiles fill the panel, so the options of a picked tool start below its edge. */
function revealOptions(options: HTMLElement | null): void {
  options?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

interface ClipToolFormProps {
  clip: ToolClip
}

/** Tool list, the options of the picked one and its run button. */
export function ClipToolForm(props: ClipToolFormProps) {
  const { clip } = props
  const { enter, exit } = useClipToolModeStore.getState()
  const run = useClipRun(clip.id)

  const picked = useClipToolModeStore((state) => {
    return state.toolKind
  })

  const priceUsd = useClipToolModeStore((state) => {
    return state.source?.priceUsd ?? null
  })

  useEffect(() => {
    return exit
  }, [exit])

  const handleRun = () => {
    if (!isNil(picked)) {
      void runClipTool(clip, picked)
    }
  }

  const isIdle = isNil(run)

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <PanelSection title="Tools">
          <div className="grid grid-cols-3 gap-1.5">
            {clipTools(clip.kind).map((kind) => {
              return (
                <ClipToolTile key={kind} kind={kind} isActive={kind === picked} onPick={enter} />
              )
            })}
          </div>
        </PanelSection>
        {isNil(picked) && clip.hasAudio && <SplitSection clip={clip} />}
        {!isNil(picked) && (
          <div key={picked} ref={revealOptions}>
            <PanelSection title={TOOL_CATALOG[picked].label}>
              <p className="text-xs text-fg-3">{toolText(clip.kind, picked)}</p>
              <VideoToolSettings toolKind={picked} place={PLACES[clip.kind]} />
            </PanelSection>
          </div>
        )}
      </div>
      <div className="border-t border-line p-3">
        {!isNil(run) && <ClipToolProgress run={run} />}
        {isIdle && !isNil(picked) && (
          <VideoToolAction priceUsd={priceUsd} isDisabled={false} onRun={handleRun} />
        )}
        {isIdle && isNil(picked) && (
          <p className="text-center text-xs text-fg-3">Pick a tool. It runs on the whole file</p>
        )}
      </div>
    </>
  )
}
