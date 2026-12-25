'use client'

import { Clapperboard, type LucideIcon, Music4 } from 'lucide-react'

import { SPLIT_INFO, SPLIT_KINDS, type SplitKind } from '@/core/editor/split-kinds'
import type { EditorClip } from '@/core/editor/types'

import { PanelSection } from '../panel/PanelSection'
import { LocalJobButton } from './LocalJobButton'
import { splitClipSound } from './split-clip'

const ICONS = { scene: Clapperboard, song: Music4 } satisfies Record<SplitKind, LucideIcon>

interface SplitSectionProps {
  clip: EditorClip
}

/** Takes the sound of a clip apart. Each part gets a track to mute, delete or mix. */
export function SplitSection(props: SplitSectionProps) {
  const { clip } = props

  return (
    <PanelSection title="Split the sound">
      <p className="text-xs text-fg-3">
        Every part gets its own track, so you can remove the voice, the music or the effects
      </p>
      {SPLIT_KINDS.map((kind) => {
        const handleRun = () => {
          void splitClipSound(clip, kind)
        }

        return (
          <LocalJobButton
            key={kind}
            kind={kind}
            modelId={SPLIT_INFO[kind].modelId}
            label={SPLIT_INFO[kind].label}
            icon={ICONS[kind]}
            onRun={handleRun}
          />
        )
      })}
    </PanelSection>
  )
}
