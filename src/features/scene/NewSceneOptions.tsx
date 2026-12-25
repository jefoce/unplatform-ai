'use client'

import { Clapperboard, Image as ImageIcon, LayoutTemplate } from 'lucide-react'
import type { ReactNode } from 'react'

import { type ClipAspect, SCENE_MODES, type SceneMode } from '@/core/scene/clip'
import { SCENE_TEMPLATES } from '@/core/scene/scene-templates'
import { OptionPopover } from '@/ui/OptionPopover'

import { AspectPopover } from './AspectPopover'
import { LengthPopover } from './LengthPopover'
import { changeNewFormat, useNewSceneStore } from './new-scene-store'

const MODE_LABELS = { clip: 'Animated', still: 'One shot' } satisfies Record<SceneMode, string>

const MODE_ICONS = {
  clip: <Clapperboard size={14} aria-hidden />,
  still: <ImageIcon size={14} aria-hidden />,
} satisfies Record<SceneMode, ReactNode>

const TEMPLATE_IDS = SCENE_TEMPLATES.map((template) => {
  return template.id
})

const TEMPLATE_LABELS = Object.fromEntries(
  SCENE_TEMPLATES.map((template) => {
    return [template.id, template.title]
  }),
)

function modeIcon(mode: SceneMode): ReactNode {
  return MODE_ICONS[mode]
}

function handleMode(mode: SceneMode): void {
  changeNewFormat({ mode })
}

function handleAspect(aspect: ClipAspect): void {
  changeNewFormat({ aspect })
}

function handleLength(seconds: number): void {
  changeNewFormat({ seconds })
}

function handleTemplate(templateId: string): void {
  useNewSceneStore.setState({ templateId })
}

/** Chips of the bar, where Image has its model and size. */
export function NewSceneOptions() {
  const { mode, aspect, seconds } = useNewSceneStore((state) => {
    return state.format
  })

  const templateId = useNewSceneStore((state) => {
    return state.templateId
  })

  return (
    <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
      <OptionPopover
        label="Kind"
        options={SCENE_MODES}
        labels={MODE_LABELS}
        value={mode}
        onValueChange={handleMode}
        icon={MODE_ICONS[mode]}
        optionIcon={modeIcon}
      />
      <OptionPopover
        label="Start from"
        options={TEMPLATE_IDS}
        labels={TEMPLATE_LABELS}
        value={templateId}
        onValueChange={handleTemplate}
        icon={<LayoutTemplate size={14} aria-hidden />}
      />
      <AspectPopover
        aspect={aspect}
        className="h-8 flex-none gap-1.5 px-2.5"
        onChange={handleAspect}
      />
      {mode === 'clip' && (
        <LengthPopover
          seconds={seconds}
          className="h-8 flex-none gap-1.5 px-2.5"
          onChange={handleLength}
        />
      )}
    </div>
  )
}
