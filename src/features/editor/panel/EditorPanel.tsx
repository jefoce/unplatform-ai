'use client'

import { type CSSProperties, useState } from 'react'

import { isOneOf } from '@/core/guards'
import { cn } from '@/lib/cn'
import type { SegmentedOption } from '@/ui/segmented-control'
import { SegmentedControl } from '@/ui/SegmentedControl'

import { EDITOR_BAR_CLASSES, EDITOR_PANEL_CLASSES } from '../editor-classes'
import { EDITOR_PANELS, type EditorPanelId, useEditorStore } from '../editor-store'
import { ToolsPanel } from '../tools/ToolsPanel'
import { ClipPanel } from './ClipPanel'
import { EffectsPanel } from './EffectsPanel'
import { MediaPanel } from './MediaPanel'
import { MixerPanel } from './MixerPanel'
import { TextPanel } from './TextPanel'

/** Six names have to fit, so they are smaller than on the other bars. */
function option(value: EditorPanelId, text: string): SegmentedOption<EditorPanelId> {
  return { value, label: <span className="text-xs">{text}</span> }
}

const OPTIONS = [
  option('media', 'Media'),
  option('text', 'Text'),
  option('clip', 'Clip'),
  option('effects', 'Effects'),
  option('tools', 'Tools'),
  option('mixer', 'Mixer'),
]

const PANELS = {
  media: MediaPanel,
  text: TextPanel,
  clip: ClipPanel,
  effects: EffectsPanel,
  tools: ToolsPanel,
  mixer: MixerPanel,
} satisfies Record<EditorPanelId, () => React.ReactNode>

const ENTER_PX = 24

function handleChange(value: string): void {
  if (isOneOf(EDITOR_PANELS, value)) {
    useEditorStore.getState().setPanel(value)
  }
}

/** Right column of the editor. One panel at a time. */
export function EditorPanel() {
  const panel = useEditorStore((state) => {
    return state.panel
  })

  const Panel = PANELS[panel]
  const place = EDITOR_PANELS.indexOf(panel)
  const [last, setLast] = useState({ place, from: 0 })

  // The new panel comes from the side its tab is on.
  if (last.place !== place) {
    setLast({ place, from: Math.sign(place - last.place) })
  }

  const isSwitched = last.from !== 0

  const enterStyle = {
    '--enter-x': `${last.from * ENTER_PX}px`,
    '--enter-y': '0px',
  } as CSSProperties

  return (
    <div
      className={cn(
        EDITOR_PANEL_CLASSES,
        'flex w-90 shrink-0 flex-col rounded-card max-compact:h-100 max-compact:w-full',
      )}
    >
      <div className={cn(EDITOR_BAR_CLASSES, 'border-b border-line')}>
        <SegmentedControl options={OPTIONS} value={panel} onChange={handleChange} size="sm" />
      </div>
      <div data-editor-panel={panel} className="flex min-h-0 flex-1 flex-col">
        <div
          key={panel}
          className={cn('flex min-h-0 flex-1 flex-col', isSwitched && 'ui-enter')}
          style={enterStyle}
        >
          <Panel />
        </div>
      </div>
    </div>
  )
}
