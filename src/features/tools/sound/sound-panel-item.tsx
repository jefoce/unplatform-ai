import { AudioLines } from 'lucide-react'

import { SPLIT_INFO } from '@/core/editor/split-kinds'
import { MIX_SPLIT } from '@/core/sound-mix/mix'

import { SOUND_PANEL } from '../panel-kind'

/** Menu row of the sound panel, for videos only. */
export const SOUND_ITEM = {
  kind: SOUND_PANEL,
  label: SPLIT_INFO[MIX_SPLIT].label,
  icon: <AudioLines size={14} aria-hidden />,
} as const
