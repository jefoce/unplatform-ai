'use client'

import { ChevronDown, Info, RotateCcw } from 'lucide-react'

import { GRADE_HUE, type GradeSection, gradeSlidersOf } from '@/core/grade/sliders'
import { cn } from '@/lib/cn'
import { useBoolean } from '@/lib/use-boolean'
import { Switch } from '@/ui/form/Switch'
import { IconButton } from '@/ui/IconButton'
import { SliderRow } from '@/ui/SliderRow'
import { Tooltip } from '@/ui/Tooltip'

import { GradeGrainSize } from './GradeGrainSize'
import { GradeSliderRow } from './GradeSliderRow'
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
  film: { title: 'Film', tip: 'The marks real film leaves: lifted blacks, glow and grain.' },
  lens: { title: 'Lens', tip: 'Darker corners and a softer picture.' },
} satisfies Record<GradeSection, SectionText>

/**
 * One collapsible slider section with a switch, a tip and a reset.
 */
export function GradeSectionCard(props: GradeSectionCardProps) {
  const { section, draft } = props
  const { title, tip } = SECTION_TEXT[section]
  const open = useBoolean(section === 'light' || section === 'color')
  const { grade } = draft
  const isOn = !grade.off.includes(section)

  const handleToggle = (): void => {
    draft.onToggleSection(section)
  }

  const handleReset = (): void => {
    draft.onResetSection(section)
  }

  const handleShadowHue = (splitShadowHue: number): void => {
    draft.onPatch({ splitShadowHue })
  }

  const handleHighlightHue = (splitHighlightHue: number): void => {
    draft.onPatch({ splitHighlightHue })
  }

  const hasHues = section === 'color' && grade.splitAmount > 0

  return (
    <section data-grade-section={section} className="rounded-control glass-control p-2">
      <div className="flex h-7 items-center gap-1">
        <button
          type="button"
          aria-expanded={open.value}
          onClick={open.toggle}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-medium text-fg"
        >
          <ChevronDown
            size={14}
            aria-hidden
            className={cn('transition', !open.value && '-rotate-90')}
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
      {open.value && (
        <div className="mt-2 flex flex-col gap-1.5">
          {gradeSlidersOf(section).map((id) => {
            return <GradeSliderRow key={id} id={id} draft={draft} isDisabled={!isOn} />
          })}
          {hasHues && (
            <>
              <SliderRow
                label="Shadow hue"
                value={grade.splitShadowHue}
                {...GRADE_HUE}
                defaultValue={230}
                isDisabled={!isOn}
                onChange={handleShadowHue}
              />
              <SliderRow
                label="Highlight hue"
                value={grade.splitHighlightHue}
                {...GRADE_HUE}
                defaultValue={70}
                isDisabled={!isOn}
                onChange={handleHighlightHue}
              />
            </>
          )}
          {section === 'film' && <GradeGrainSize draft={draft} />}
        </div>
      )}
    </section>
  )
}
