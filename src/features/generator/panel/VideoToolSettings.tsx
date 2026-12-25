'use client'

import { isEmpty, isNil } from 'lodash-es'

import type { ToolKind } from '@/core/tools/tool-kind'
import { PanelToolOptions } from '@/features/tools/PanelToolOptions'

import { isModelShown } from '../generate/tool-bar-sources'
import { SETTINGS_CHIPS_CLASSES } from './SettingsRow'
import {
  type ToolSettingsPlace,
  useVideoToolSettings,
  VIDEO_TOOL_PLACE,
} from './use-video-tool-settings'
import { VideoToolChoiceSetting } from './VideoToolChoiceSetting'
import { VideoToolModel } from './VideoToolModel'
import { VideoToolNumberSettings } from './VideoToolNumberSettings'

interface VideoToolSettingsProps {
  toolKind: ToolKind
  place?: ToolSettingsPlace
}

/**
 * Tool parameters beside the video panel input, in the settings row slot.
 */
export function VideoToolSettings(props: VideoToolSettingsProps) {
  const { toolKind, place = VIDEO_TOOL_PLACE } = props
  const settings = useVideoToolSettings({ toolKind, place })
  const inputs = settings.inputs

  if (isNil(inputs)) {
    return null
  }

  return (
    <div data-video-tool-settings className="mt-2 flex flex-col gap-2">
      <div className={SETTINGS_CHIPS_CLASSES}>
        {isModelShown(toolKind, settings.list.length) && (
          <VideoToolModel
            sources={settings.list}
            source={settings.shownSource}
            onSelect={settings.handleModelSelect}
            onDownloadModels={settings.handleDownloadModels}
          />
        )}

        {settings.choiceSpecs.map((spec) => {
          return (
            <VideoToolChoiceSetting
              key={spec.id}
              spec={spec}
              inputs={inputs}
              source={settings.source}
              onPick={settings.handlePick}
            />
          )
        })}

        {!isEmpty(settings.numberSpecs) && (
          <VideoToolNumberSettings
            specs={settings.numberSpecs}
            inputs={inputs}
            source={settings.source}
            onFocusChange={settings.handleFocus}
            onAutoFocus={settings.handleAutoFocus}
            onStrengthChange={settings.handleStrength}
          />
        )}
      </div>

      <PanelToolOptions
        options={settings.extraOptions}
        values={settings.extraValues}
        onChange={settings.handleOptionChange}
      />
    </div>
  )
}
