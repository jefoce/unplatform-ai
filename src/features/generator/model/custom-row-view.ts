import { isEmpty, isNil } from 'lodash-es'

import { CATALOG_CHECKING_REASON, CATALOG_STALE_REASON } from '@/core/catalog'
import { presetText } from '@/core/mlx/mlx-text'
import { CUSTOM_NOT_SERVED_MESSAGE } from '@/core/providers/custom-messages'

import type { PickerRow } from './picker-groups'

type RowState = 'ok' | 'stale' | 'invalid' | 'missing' | 'checking' | 'unreachable'

interface RowStateView {
  isBlocked: boolean
  note: string | null
  staleHint: string | null

  /** Where the row says its reason, null when it says nothing. */
  reasonPlace: 'line' | 'button' | 'button-and-title' | null
}

const OPEN: RowStateView = { isBlocked: false, note: null, staleHint: null, reasonPlace: null }
const BLOCKED: RowStateView = { ...OPEN, isBlocked: true }

const STATE_VIEWS = {
  ok: OPEN,
  stale: { ...OPEN, staleHint: CATALOG_STALE_REASON },
  invalid: { ...BLOCKED, reasonPlace: 'line' },
  missing: { ...BLOCKED, note: CUSTOM_NOT_SERVED_MESSAGE, reasonPlace: 'button' },
  checking: BLOCKED,
  unreachable: { ...BLOCKED, note: '(unreachable)', reasonPlace: 'button-and-title' },
} satisfies Record<RowState, RowStateView>

function rowState(row: PickerRow): RowState {
  if (row.status === 'invalid' || row.status === 'missing') {
    return row.status
  }

  if (row.status === 'unverified') {
    if (row.reason === CATALOG_CHECKING_REASON) {
      return 'checking'
    }

    return 'unreachable'
  }

  if (row.status === 'available' && !isNil(row.reason)) {
    return 'stale'
  }

  return 'ok'
}

export interface CustomRowView {
  isBlocked: boolean
  note: string | null
  staleHint: string | null
  hasReasonLine: boolean
  disabledTitle: string | undefined
  titleHint: string
}

/** The stale hint in the words of the row's endpoint. */
function staleHintOf(row: PickerRow, hint: string | null): string | null {
  if (isNil(hint)) {
    return null
  }

  return presetText(row.id, hint)
}

/**
 * What a ComfyUI or MLX row shows for its catalog state. Pure, so every state can be tested.
 */
export function customRowView(row: PickerRow): CustomRowView {
  const { isBlocked, note, staleHint, reasonPlace }: RowStateView = STATE_VIEWS[rowState(row)]
  const reason = presetText(row.id, row.reason ?? '')
  const isInTitle = reasonPlace === 'button-and-title'
  const isOnButton = reasonPlace === 'button' || isInTitle
  const titleHint = isInTitle ? reason : row.title
  let disabledTitle: string | undefined

  if (isOnButton && !isEmpty(reason)) {
    disabledTitle = reason
  }

  return {
    isBlocked,
    note,
    staleHint: staleHintOf(row, staleHint),
    hasReasonLine: reasonPlace === 'line' && !isEmpty(reason),
    disabledTitle,
    titleHint,
  }
}
