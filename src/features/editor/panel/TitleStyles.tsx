'use client'

import { useMemo } from 'react'

import { titleHeight } from '@/core/editor/title-layout'
import { NEW_TITLE } from '@/core/editor/title-schema'
import { titleStateAt } from '@/core/editor/title-state'
import {
  applyTitleStyle,
  TITLE_STYLE_LABELS,
  TITLE_STYLES,
  type TitleStyle,
} from '@/core/editor/title-styles'
import { FULL_BOX } from '@/core/editor/types'
import { cn } from '@/lib/cn'

import { emptyClip } from '../new-items'
import { drawTitle } from '../preview/title-picture'

const LETTER = 44
const TILE_WIDTH = 176

/** A style on one word, drawn by the same code as the title itself. */
function stylePicture(style: TitleStyle): string {
  const title = {
    ...applyTitleStyle({ ...NEW_TITLE, text: 'Text' }, style),
    moveIn: 'none' as const,
    loop: 'none' as const,
  }

  const clip = { ...emptyClip('title'), box: FULL_BOX, title }

  return drawTitle({
    state: titleStateAt(clip, { frame: 0, fps: 1 }),
    place: {
      box: { width: TILE_WIDTH, height: LETTER * titleHeight(title) },
      bleed: LETTER * 0.2,
      letter: LETTER,
    },
    scale: 1,
  }).toDataURL()
}

interface TitleStylesProps {
  onPick: (style: TitleStyle) => void

  /** Four tiles in a row instead of three. */
  isCompact?: boolean
}

/** Ready looks with their own movement. */
export function TitleStyles(props: TitleStylesProps) {
  const pictures = useMemo(() => {
    return TITLE_STYLES.map((style) => {
      return { style, src: stylePicture(style) }
    })
  }, [])

  const { isCompact = false } = props
  const columnsClass = isCompact ? 'grid-cols-4' : 'grid-cols-3'

  return (
    <div className={cn('grid gap-1.5', columnsClass)}>
      {pictures.map(({ style, src }) => {
        const handleClick = () => {
          props.onPick(style)
        }

        return (
          <button
            key={style}
            type="button"
            data-title-style={style}
            onClick={handleClick}
            className="flex min-w-0 flex-col items-center gap-0.5 rounded-chip border border-line bg-stage pb-1 ui-press hover:border-fg-3 focus-visible:border-fg-3"
          >
            <span
              className="h-10 w-full bg-contain bg-center bg-no-repeat"
              style={{ backgroundImage: `url(${src})` }}
            />
            <span className="text-3xs text-fg-3">{TITLE_STYLE_LABELS[style]}</span>
          </button>
        )
      })}
    </div>
  )
}
