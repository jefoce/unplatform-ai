import { describe, expect, it } from 'vitest'

import { CATALOG_CHECKING_REASON, CATALOG_STALE_REASON } from '@/core/catalog'
import { CUSTOM_NOT_SERVED_MESSAGE } from '@/core/providers/custom-messages'
import { type CustomRowView, customRowView } from '@/features/generator/model/custom-row-view'
import type { PickerRow } from '@/features/generator/model/picker-groups'

const ROW: PickerRow = {
  id: 'custom.cu1.video',
  title: 'Custom Video',
  icon: 'sparkles',
  description: '',
  priceText: '',
  badge: 'CU1',
  isCustom: true,
  resolutionText: null,
  durationText: null,
  hasAudio: false,
  mediaKind: 'video',
}

const OK: CustomRowView = {
  isBlocked: false,
  note: null,
  staleHint: null,
  hasReasonLine: false,
  disabledTitle: undefined,
  titleHint: 'Custom Video',
}

const CASES: [string, Pick<PickerRow, 'status' | 'reason'>, CustomRowView][] = [
  ['ok', { status: 'available', reason: null }, OK],
  ['stale', { status: 'available', reason: 'old' }, { ...OK, staleHint: CATALOG_STALE_REASON }],
  [
    'invalid',
    { status: 'invalid', reason: 'Bad workflow' },
    { ...OK, isBlocked: true, hasReasonLine: true },
  ],
  ['invalid without a reason', { status: 'invalid', reason: null }, { ...OK, isBlocked: true }],
  [
    'missing',
    { status: 'missing', reason: 'Gone' },
    { ...OK, isBlocked: true, note: CUSTOM_NOT_SERVED_MESSAGE, disabledTitle: 'Gone' },
  ],
  [
    'checking',
    { status: 'unverified', reason: CATALOG_CHECKING_REASON },
    { ...OK, isBlocked: true },
  ],
  [
    'unreachable',
    { status: 'unverified', reason: 'No answer' },
    {
      ...OK,
      isBlocked: true,
      note: '(unreachable)',
      disabledTitle: 'No answer',
      titleHint: 'No answer',
    },
  ],
]

describe('customRowView', () => {
  it.each(CASES)('describes the %s state', (_, state, expected) => {
    expect(customRowView({ ...ROW, ...state })).toEqual(expected)
  })
})
