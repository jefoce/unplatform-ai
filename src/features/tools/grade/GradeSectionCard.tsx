'use client'

import { useState } from 'react'
import { ChevronDown, Info, RotateCcw } from 'lucide-react'

import { type GradeSection, gradeSlidersOf, isMotionSlider } from '@/core/grade/sliders'
import { cn } from '@/lib/cn'
import { Switch } from '@/ui/form/Switch'
import { IconButton } from '@/ui/IconButton'
import { Tooltip } from '@/ui/Tooltip'

import { GradeGrainSize } from './GradeGrainSize'
import { GradeSliderRow } from './GradeSliderRow'
import { GradeSplitHues } from './GradeSplitHues'
import type { GradeDraft } from './use-grade-draft'

interface GradeSectionCardProps {
  section: GradeSection
  draft: GradeDraft
}

interface SectionText {
  title: string
  tip: string
}

const SECTION_TEXT = {
  light: { title: 'Light', tip: 'Brightness and contrast. Exposure works in camera stops.' },
  color: { title: 'Color', tip: 'Vibrance lifts dull colors first and spares skin.' },
  film: {
    title: 'Film',
    tip: 'The marks real film leaves: lifted blacks, glow, grain, dust and shake.',
  },
  lens: {
    title: 'Lens',
    tip: 'What an old lens does: dark or soft corners, bent lines and color fringes.',
  },
} satisfies Record<GradeSection, SectionText>

/**
 * One collapsible slider section with a switch, a tip and a reset.
 */
export function GradeSectionCard(props: GradeSectionCardProps) {
  const { section, draft } = props
  const { title, tip } = SECTION_TEXT[section]
  const { grade } = draft
  const [shouldOpen, setShouldOpen] = useState<boolean | null>(null)

  const sliders = gradeSlidersOf(section).filter((id) => {
    return !draft.isStill || !isMotionSlider(id)
  })

  // A look that uses film or lens effects opens their section, until the user closes it.
  const isUsed = sliders.some((id) => {
    return grade[id] !== 0
  })

  const isOpen = shouldOpen ?? (section === 'light' || section === 'color' || isUsed)
  const isOn = !grade.off.includes(section)

  const handleOpen = (): void => {
    setShouldOpen(!isOpen)
  }

  const handleToggle = (): void => {
    draft.onToggleSection(section)
  }

  const handleReset = (): void => {
    draft.onResetSection(section)
  }

  const hasHues = section === 'color' && grade.splitAmount > 0

  return (
    <section data-grade-section={section} className="rounded-control glass-control p-2">
      <div className="flex h-7 items-center gap-1">
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={handleOpen}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-medium text-fg"
        >
          <ChevronDown
            size={14}
            aria-hidden
            className={cn('transition', !isOpen && '-rotate-90')}
          />
          {title}
        </button>
        <Tooltip content={tip}>
          <span className="flex size-6 items-center justify-center text-fg-3">
            <Info size={13} aria-label={tip} />
          </span>
        </Tooltip>
        <IconButton label={`Reset ${title}`} size="sm" onClick={handleReset}>
          <RotateCcw size={13} aria-hidden />
        </IconButton>
        <Switch checked={isOn} onCheckedChange={handleToggle} aria-label={`${title} on or off`} />
      </div>
      {isOpen && (
        <div className="mt-2 flex flex-col gap-1.5">
          {sliders.map((id) => {
            return <GradeSliderRow key={id} id={id} draft={draft} isDisabled={!isOn} />
          })}
          {hasHues && <GradeSplitHues draft={draft} isDisabled={!isOn} />}
          {section === 'film' && <GradeGrainSize draft={draft} />}
        </div>
      )}
    </section>
  )
}
