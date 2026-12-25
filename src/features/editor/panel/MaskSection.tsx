'use client'

import { isNil } from 'lodash-es'
import {
  Circle,
  CircleOff,
  type LucideIcon,
  Move,
  RectangleHorizontal,
  Rows2,
  Rows3,
} from 'lucide-react'

import {
  type ClipMask,
  MASK_LABELS,
  MASK_SHAPES,
  MASK_SIZE_MIN,
  type MaskShape,
  newMask,
} from '@/core/editor/clip-mask'
import { contentLayout } from '@/core/editor/picture'
import type { EditorClip, EditorProject } from '@/core/editor/types'
import { Button } from '@/ui/Button'

import { changeSelected, editSelected } from '../editor-commands'
import { SwitchRow } from '../export/SwitchRow'
import { editMaskOf, useMaskEdit } from '../mask-edit-store'
import { degrees, gainPercent, percent } from './format-value'
import { IconTile } from './IconTile'
import { PanelSection } from './PanelSection'
import { ShareButton } from './ShareButton'
import { ValueSlider } from './ValueSlider'

interface MaskSectionProps {
  project: EditorProject
  clip: EditorClip
}

const ICONS = {
  rectangle: RectangleHorizontal,
  ellipse: Circle,
  split: Rows2,
  band: Rows3,
} satisfies Record<MaskShape, LucideIcon>

type MaskNumber = 'x' | 'y' | 'width' | 'height' | 'turn' | 'round' | 'feather'

interface MaskSlider {
  key: MaskNumber
  label: string
  min: number
  max: number
  step: number
  resetTo: number
  format: (value: number) => string
  shapes: readonly MaskShape[]
}

const SHARE = { step: 0.01, format: gainPercent }

const SLIDERS: readonly MaskSlider[] = [
  { key: 'x', label: 'Left to right', min: 0, max: 1, resetTo: 0.5, shapes: MASK_SHAPES, ...SHARE },
  { key: 'y', label: 'Top to bottom', min: 0, max: 1, resetTo: 0.5, shapes: MASK_SHAPES, ...SHARE },
  {
    key: 'width',
    label: 'Width',
    min: MASK_SIZE_MIN,
    max: 1,
    resetTo: 0.6,
    shapes: ['rectangle', 'ellipse'],
    ...SHARE,
  },
  {
    key: 'height',
    label: 'Height',
    min: MASK_SIZE_MIN,
    max: 1,
    resetTo: 0.6,
    shapes: ['rectangle', 'ellipse', 'band'],
    ...SHARE,
  },
  {
    key: 'turn',
    label: 'Rotation',
    min: -180,
    max: 180,
    step: 1,
    resetTo: 0,
    format: degrees,
    shapes: MASK_SHAPES,
  },
  {
    key: 'round',
    label: 'Round corners',
    min: 0,
    max: 100,
    step: 1,
    resetTo: 0,
    format: percent,
    shapes: ['rectangle'],
  },
  {
    key: 'feather',
    label: 'Soft edge',
    min: 0,
    max: 100,
    step: 1,
    resetTo: 0,
    format: percent,
    shapes: MASK_SHAPES,
  },
]

function withMask(change: Partial<ClipMask>): (clip: EditorClip) => EditorClip {
  return (clip) => {
    if (isNil(clip.mask)) {
      return clip
    }

    return { ...clip, mask: { ...clip.mask, ...change } }
  }
}

function handleNone(): void {
  editMaskOf(null)

  editSelected((clip) => {
    return { ...clip, mask: null }
  })
}

function handleInvert(isInverted: boolean): void {
  editSelected(withMask({ isInverted }))
}

/** Cuts the picture with one simple shape. The rest of it shows what is below. */
export function MaskSection(props: MaskSectionProps) {
  const { project, clip } = props
  const { mask } = clip

  const isEditing = useMaskEdit((state) => {
    return state.clipId === clip.id
  })

  const pick = (shape: MaskShape) => {
    const source = clip.sourceSize ?? project.size
    const { size } = contentLayout(clip, { canvas: project.size, source })

    editSelected((current) => {
      const { mask: old } = current
      const mask = newMask(shape, size)

      if (isNil(old)) {
        return { ...current, mask }
      }

      // Another shape gets its own size and keeps the rest.
      return { ...current, mask: { ...old, shape, width: mask.width, height: mask.height } }
    })

    editMaskOf(clip.id)
  }

  const handleEditing = () => {
    const next = isEditing ? null : clip.id

    editMaskOf(next)
  }

  return (
    <PanelSection title="Mask" action={!isNil(mask) && <ShareButton style="mask" />}>
      <div data-mask-shapes className="grid grid-cols-5 gap-1.5">
        <IconTile label="None" icon={CircleOff} isActive={isNil(mask)} onClick={handleNone} />
        {MASK_SHAPES.map((shape) => {
          const handleClick = () => {
            pick(shape)
          }

          return (
            <IconTile
              key={shape}
              label={MASK_LABELS[shape]}
              icon={ICONS[shape]}
              isActive={mask?.shape === shape}
              onClick={handleClick}
            />
          )
        })}
      </div>
      {!isNil(mask) && (
        <>
          <Button size="sm" variant="soft" aria-pressed={isEditing} onClick={handleEditing}>
            <Move size={13} aria-hidden />
            {isEditing && 'Done, move the picture again'}
            {!isEditing && 'Move the mask on the player'}
          </Button>
          {SLIDERS.filter((slider) => {
            return slider.shapes.includes(mask.shape)
          }).map(({ key, label, min, max, step, resetTo, format }) => {
            const handleChange = (value: number) => {
              changeSelected(withMask({ [key]: value }))
            }

            return (
              <ValueSlider
                key={key}
                label={label}
                min={min}
                max={max}
                step={step}
                resetTo={resetTo}
                format={format}
                value={mask[key]}
                onChange={handleChange}
              />
            )
          })}
          <SwitchRow label="Invert" isOn={mask.isInverted} onChange={handleInvert} />
        </>
      )}
    </PanelSection>
  )
}
