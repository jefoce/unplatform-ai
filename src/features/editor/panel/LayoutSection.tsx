'use client'

import { type ClipBox, type ClipFit, type EditorClip, FULL_BOX } from '@/core/editor/types'
import { isOneOf } from '@/core/guards'
import { cn } from '@/lib/cn'
import type { SegmentedOption } from '@/ui/segmented-control'
import { SegmentedControl } from '@/ui/SegmentedControl'

import { editSelected } from '../editor-commands'
import { PanelSection } from './PanelSection'
import { SettingSlider } from './SettingSlider'

interface LayoutSectionProps {
  clip: EditorClip
}

interface LayoutPreset {
  label: string
  box: ClipBox
}

const PRESETS: LayoutPreset[] = [
  { label: 'Full', box: FULL_BOX },
  { label: 'Left half', box: { x: 0, y: 0, width: 0.5, height: 1 } },
  { label: 'Right half', box: { x: 0.5, y: 0, width: 0.5, height: 1 } },
  { label: 'Top half', box: { x: 0, y: 0, width: 1, height: 0.5 } },
  { label: 'Bottom half', box: { x: 0, y: 0.5, width: 1, height: 0.5 } },
  { label: 'Corner', box: { x: 0.64, y: 0.06, width: 0.32, height: 0.32 } },
]

const FIT_OPTIONS: SegmentedOption<ClipFit>[] = [
  { value: 'fit', label: 'Fit' },
  { value: 'fill', label: 'Fill' },
]

const LAYOUT_FITS = ['fit', 'fill'] as const satisfies readonly ClipFit[]

function handleFit(value: string): void {
  if (isOneOf(LAYOUT_FITS, value)) {
    editSelected((clip) => {
      return { ...clip, fit: value }
    })
  }
}

function sameBox(a: ClipBox, b: ClipBox): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

/** Place on the canvas. Free moves happen on the stage. */
export function LayoutSection(props: LayoutSectionProps) {
  const { clip } = props
  const hasPresets = clip.kind !== 'title'
  // Bars are a kind of Fit. They have their own section.
  const isFill = clip.fit === 'fill'
  const shownFit = isFill ? 'fill' : 'fit'

  return (
    <PanelSection title="Picture">
      {hasPresets && (
        <div className="flex items-center gap-1.5">
          {PRESETS.map(({ label, box }) => {
            const handleClick = () => {
              editSelected((current) => {
                // Half screens look best filled, so nobody has to find the switch.
                const fit = box === FULL_BOX ? current.fit : 'fill'

                return { ...current, box, fit }
              })
            }

            return (
              <button
                key={label}
                type="button"
                aria-label={label}
                title={label}
                onClick={handleClick}
                className={cn(
                  'relative h-7 flex-1 rounded-chip border border-line-strong bg-stage hover:border-fg-3',
                  sameBox(clip.box, box) && 'border-accent hover:border-accent',
                )}
              >
                <span
                  className="absolute rounded-xs bg-fg/60"
                  style={{
                    left: `${box.x * 100}%`,
                    top: `${box.y * 100}%`,
                    width: `${box.width * 100}%`,
                    height: `${box.height * 100}%`,
                  }}
                />
              </button>
            )
          })}
          <SegmentedControl
            options={FIT_OPTIONS}
            value={shownFit}
            onChange={handleFit}
            size="sm"
            className="w-24 shrink-0"
          />
        </div>
      )}
      <SettingSlider clip={clip} setting="opacity" resetTo={100} />
    </PanelSection>
  )
}
