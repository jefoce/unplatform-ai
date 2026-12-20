'use client'

import { isEmpty, isNil } from 'lodash-es'

import type { ToolKind } from '@/core/tools/tool-kind'
import { PanelToolOptions } from '@/features/tools/panel-tool-options'

import { isModelShown } from '../generate/tool-bar-sources'
import { useVideoToolSettings } from './use-video-tool-settings'
import { VideoToolChoiceSetting } from './VideoToolChoiceSetting'
import { VideoToolModel } from './VideoToolModel'
import { VideoToolNumberSettings } from './VideoToolNumberSettings'

interface VideoToolSettingsProps {
  toolKind: ToolKind
}

/**
 * Tool parameters beside the video panel input, in the settings row slot.
 */
export function VideoToolSettings(props: VideoToolSettingsProps) {
  const { toolKind } = props
  const settings = useVideoToolSettings({ toolKind })
  const inputs = settings.inputs

  if (isNil(inputs)) {
    return null
  }

  return (
    <div data-video-tool-settings className="mt-2 flex flex-col gap-2">
      {isModelShown(toolKind, settings.list.length) && (
        <div className="flex">
          <VideoToolModel
            sources={settings.list}
            source={settings.shownSource}
            onSelect={settings.handleModelSelect}
            onDownloadModels={settings.handleDownloadModels}
          />
        </div>
      )}

      {!isEmpty(settings.choiceSpecs) && (
        <div className="grid grid-cols-1 gap-2">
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
        </div>
      )}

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

      <PanelToolOptions
        options={settings.extraOptions}
        values={settings.extraValues}
        onChange={settings.handleOptionChange}
      />
    </div>
  )
}
