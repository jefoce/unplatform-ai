'use client'

import { isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'

const ACTION_CLASSES =
  'rounded-chip bg-solid-overlay px-1.5 py-0.5 text-3xs/tight text-fg hover:bg-stage'

interface ReferenceBrokenActionsProps {
  label?: string
  onRelink?: () => void
  onRemove?: () => void
}

function actionLabel(action: 'Relink' | 'Remove', label?: string): string {
  if (!isNonEmptyString(label)) {
    return action
  }

  return `${action} ${label}`
}

/**
 * Relink and Remove buttons shown on a broken reference tile.
 */
export function ReferenceBrokenActions(props: ReferenceBrokenActionsProps) {
  const { label } = props
  const hasRelink = !isNil(props.onRelink)
  const hasRemove = !isNil(props.onRemove)

  return (
    <span className="flex items-center gap-1">
      {hasRelink && (
        <button
          type="button"
          aria-label={actionLabel('Relink', label)}
          onClick={props.onRelink}
          className={ACTION_CLASSES}
        >
          Relink
        </button>
      )}
      {hasRemove && (
        <button
          type="button"
          aria-label={actionLabel('Remove', label)}
          onClick={props.onRemove}
          className={ACTION_CLASSES}
        >
          Remove
        </button>
      )}
    </span>
  )
}
