'use client'

import type { ReactNode } from 'react'

import type { ToolKind } from '@/core/tools/tool-kind'
import { cn } from '@/lib/cn'

import {
  MODEL_HEADER_CLASSES,
  MODEL_ROW_CLASSES,
  type ModelRowHeaderAlign,
  modelRowStateClasses,
} from './model-row-classes'
import { ModelRowCheck } from './ModelRowCheck'
import { ModelRowIcon } from './ModelRowIcon'

interface ModelRowFrameButton {
  toolKind: ToolKind | undefined
  describedBy: string | undefined
  title: string | undefined
  hasBlockedOpacity: boolean
}

interface ModelRowFrameProps {
  modelId: string
  isSelected: boolean
  isBlocked: boolean
  headerAlign: ModelRowHeaderAlign
  button: ModelRowFrameButton
  icon: ReactNode
  title: ReactNode
  headerExtra: ReactNode
  price: ReactNode
  children: ReactNode
  onSelect: (id: string) => void
}

/**
 * Button shell, icon, header, text column and check shared by every model row.
 */
export function ModelRowFrame(props: ModelRowFrameProps) {
  const { icon, title, headerExtra, price, children } = props

  const handleSelect = (): void => {
    if (props.isBlocked) {
      return
    }

    props.onSelect(props.modelId)
  }

  return (
    <button
      type="button"
      data-demo-model={props.modelId}
      data-tool-picker-row={props.button.toolKind}
      onClick={handleSelect}
      disabled={props.isBlocked}
      aria-pressed={props.isSelected}
      aria-describedby={props.button.describedBy}
      title={props.button.title}
      className={cn(
        MODEL_ROW_CLASSES,
        modelRowStateClasses(props.isSelected, props.isBlocked),
        props.button.hasBlockedOpacity && props.isBlocked && 'opacity-50',
      )}
    >
      <ModelRowIcon>{icon}</ModelRowIcon>
      <span className="min-w-0 flex-1">
        <span className={MODEL_HEADER_CLASSES[props.headerAlign]}>
          {title}
          {headerExtra}
          {price}
        </span>
        {children}
      </span>
      <ModelRowCheck isSelected={props.isSelected} />
    </button>
  )
}
