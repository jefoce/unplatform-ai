'use client'

import type { ToolKind } from '@/core/tools/tool-kind'
import type { QuotePriceValues } from '@/ui/Price'

import { EditModelPicker } from '../edit/EditModelPicker'
import { EditSettings } from '../edit/EditSettings'
import { ModelPicker } from '../model/ModelPicker'
import { useGeneratorStore } from '../store/store'
import { SettingsRow } from './SettingsRow'

interface PanelModelProps {
  quote: QuotePriceValues
  priceHint: string | null
  onSelectTool: (tool: ToolKind) => void
}

/**
 * Model and settings of the mode on show. Edit lists only models that edit videos.
 */
export function PanelModel(props: PanelModelProps) {
  const { quote, priceHint } = props

  const isEdit = useGeneratorStore((state) => {
    return state.tab === 'edit'
  })

  if (isEdit) {
    return (
      <>
        <EditModelPicker quote={quote} priceHint={priceHint} />
        <EditSettings />
      </>
    )
  }

  return (
    <>
      <ModelPicker quote={quote} priceHint={priceHint} onSelectTool={props.onSelectTool} />
      <SettingsRow />
    </>
  )
}
