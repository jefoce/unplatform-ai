'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import { isOneOf } from '@/core/guards'
import type { SegmentedOption } from '@/ui/segmented-control'
import { SegmentedControl } from '@/ui/SegmentedControl'

import { useSelectedClip } from '../editor-store'
import { EffectSection } from './EffectSection'
import { FilterSection } from './FilterSection'
import { GradeTab } from './GradeTab'
import { PanelHint } from './PanelHint'
import { PointsBar } from './PointsBar'
import { TitleEffects } from './TitleEffects'
import { useEffectPictures } from './use-effect-pictures'

const STYLE_TABS = ['effects', 'grade'] as const

type StyleTab = (typeof STYLE_TABS)[number]

const OPTIONS: SegmentedOption<StyleTab>[] = [
  { value: 'effects', label: 'Filters and effects' },
  { value: 'grade', label: 'Adjust' },
]

interface StyleTabState {
  tab: StyleTab
}

/** Kept while other panels are open. */
const useStyleTab = create<StyleTabState>(() => {
  return { tab: 'effects' }
})

function handleTab(tab: string): void {
  if (isOneOf(STYLE_TABS, tab)) {
    useStyleTab.setState({ tab })
  }
}

/** Filters, effects and the grade of a picture clip, or the effects of a title. */
export function EffectsPanel() {
  const clip = useSelectedClip()
  const pictures = useEffectPictures(clip)

  const tab = useStyleTab((state) => {
    return state.tab
  })

  if (clip?.kind === 'title') {
    return <TitleEffects clip={clip} />
  }

  if (isNil(clip) || clip.kind === 'audio') {
    return <PanelHint text="Select a video, an image or a title to style it" />
  }

  return (
    <>
      <div className="shrink-0 border-b border-line p-2">
        <SegmentedControl options={OPTIONS} value={tab} onChange={handleTab} size="sm" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <PointsBar clip={clip} />
        {tab === 'effects' && (
          <>
            <FilterSection clip={clip} pictures={pictures} />
            <EffectSection clip={clip} pictures={pictures} />
          </>
        )}
        {tab === 'grade' && <GradeTab clip={clip} />}
      </div>
    </>
  )
}
