'use client'

import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  CaseUpper,
  Italic,
  type LucideIcon,
} from 'lucide-react'

import { type ClipTitle, TITLE_ALIGNS, type TitleAlign } from '@/core/editor/title-schema'

import { editTitle } from '../title/title-commands'
import { ToolButton } from '../ToolButton'

type TitleSwitch = 'isBold' | 'isItalic' | 'isUpper'

function toggle(key: TitleSwitch): () => void {
  return () => {
    editTitle((title) => {
      return { ...title, [key]: !title[key] }
    })
  }
}

const handleBold = toggle('isBold')
const handleItalic = toggle('isItalic')
const handleUpper = toggle('isUpper')

interface AlignInfo {
  label: string
  icon: LucideIcon
}

const ALIGNS = {
  left: { label: 'Left', icon: AlignLeft },
  center: { label: 'Center', icon: AlignCenter },
  right: { label: 'Right', icon: AlignRight },
} satisfies Record<TitleAlign, AlignInfo>

interface TitleButtonsProps {
  title: ClipTitle
}

/** Weight, slant, capitals and side of the text. */
export function TitleButtons(props: TitleButtonsProps) {
  const { title } = props

  return (
    <div className="flex items-center gap-1">
      <ToolButton label="Bold" icon={Bold} isActive={title.isBold} onClick={handleBold} />
      <ToolButton label="Italic" icon={Italic} isActive={title.isItalic} onClick={handleItalic} />
      <ToolButton
        label="Capitals"
        icon={CaseUpper}
        isActive={title.isUpper}
        onClick={handleUpper}
      />
      <span className="mx-1 h-4 w-px bg-line-strong" />
      {TITLE_ALIGNS.map((align) => {
        const handleAlign = () => {
          editTitle((current) => {
            return { ...current, align }
          })
        }

        return (
          <ToolButton
            key={align}
            label={ALIGNS[align].label}
            icon={ALIGNS[align].icon}
            isActive={title.align === align}
            onClick={handleAlign}
          />
        )
      })}
    </div>
  )
}
