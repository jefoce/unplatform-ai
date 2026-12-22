'use client'

import { isNil } from 'lodash-es'
import { Layers2, Monitor, Square, SquareDashed, Wand2 } from 'lucide-react'
import type { ReactNode } from 'react'

import { imageResolutionChoices, imageResolutionDisplay } from '@/core/presets/common/display'
import type {
  ImageAspectChoice,
  ImageBackground,
  ImageOption,
  ImagePreset,
} from '@/core/presets/image/types'
import { aspectLabel } from '@/features/shared/aspect-label'
import { QualityOptionPopover } from '@/features/shared/QualityOptionPopover'
import { OptionPopover } from '@/ui/OptionPopover'
import { RatioIcon } from '@/ui/RatioIcon'

import { useImageGeneratorStore } from '../store'
import { ComplexityChip } from './ComplexityChip'
import { ImageLocalOptions } from './ImageLocalOptions'
import { ImageSeedChip } from './ImageSeedChip'

const BACKGROUND_ICONS: Record<ImageBackground, ReactNode> = {
  auto: <Wand2 size={14} aria-hidden />,
  opaque: <Square size={14} aria-hidden />,
  transparent: <SquareDashed size={14} aria-hidden />,
  unknown: <Square size={14} aria-hidden />,
}

function valuesOf<T extends string>(options: readonly ImageOption<T>[]): T[] {
  return options.map((option) => {
    return option.value
  })
}

function labelsOf<T extends string>(
  options: readonly ImageOption<T>[],
): Partial<Record<T, string>> {
  return options.reduce<Partial<Record<T, string>>>((labels, option) => {
    labels[option.value] = option.label

    return labels
  }, {})
}

function aspectIcon(value: ImageAspectChoice): ReactNode {
  return <RatioIcon ratio={value} size={14} />
}

function backgroundIcon(value: ImageBackground): ReactNode {
  return BACKGROUND_ICONS[value]
}

function resolutionIcon(): ReactNode {
  return <Monitor size={14} aria-hidden />
}

function resolutionDetailFor(
  preset: ImagePreset,
  aspect: string,
): (value: string) => string | null {
  return (value) => {
    return imageResolutionDisplay(preset, { resolution: value, aspect }).detail
  }
}

interface ImageOptionsRowProps {
  preset: ImagePreset
}

function useImageOptionsState() {
  const aspectRatio = useImageGeneratorStore((state) => {
    return state.aspectRatio
  })

  const resolution = useImageGeneratorStore((state) => {
    return state.resolution
  })

  const quality = useImageGeneratorStore((state) => {
    return state.quality
  })

  const background = useImageGeneratorStore((state) => {
    return state.background
  })

  const setAspectRatio = useImageGeneratorStore((state) => {
    return state.setAspectRatio
  })

  const setResolution = useImageGeneratorStore((state) => {
    return state.setResolution
  })

  const setQuality = useImageGeneratorStore((state) => {
    return state.setQuality
  })

  const setBackground = useImageGeneratorStore((state) => {
    return state.setBackground
  })

  return {
    aspectRatio,
    resolution,
    quality,
    background,
    setAspectRatio,
    setResolution,
    setQuality,
    setBackground,
  }
}

function aspectOptionsOf(preset: ImagePreset): ImageOption<ImageAspectChoice>[] {
  return preset.aspectRatios.map((value) => {
    return { value, label: aspectLabel(value) }
  })
}

/**
 * Resolution, aspect, quality and background chips from the active preset.
 */
export function ImageOptionsRow(props: ImageOptionsRowProps) {
  const { preset } = props

  const {
    aspectRatio,
    resolution,
    quality,
    background,
    setAspectRatio,
    setResolution,
    setQuality,
    setBackground,
  } = useImageOptionsState()

  const aspects = aspectOptionsOf(preset)
  const resolutionChoices = imageResolutionChoices(preset, aspectRatio)
  const displayQuality = quality ?? preset.defaultQuality

  return (
    <>
      <OptionPopover
        label="Aspect"
        options={valuesOf(aspects)}
        labels={labelsOf(aspects)}
        value={aspectRatio}
        onValueChange={setAspectRatio}
        icon={<RatioIcon ratio={aspectRatio} size={14} />}
        optionIcon={aspectIcon}
        contentClassName="max-h-[min(60vh,22rem)] overflow-y-auto"
      />

      {!isNil(preset.resolutions) && !isNil(resolution) && (
        <OptionPopover
          label="Resolution"
          options={valuesOf(resolutionChoices)}
          labels={labelsOf(resolutionChoices)}
          value={resolution}
          onValueChange={setResolution}
          icon={<Monitor size={14} aria-hidden />}
          optionIcon={resolutionIcon}
          optionDetail={resolutionDetailFor(preset, aspectRatio)}
          contentClassName="max-h-[min(60vh,22rem)] overflow-y-auto"
        />
      )}

      {!isNil(preset.qualities) && !isNil(displayQuality) && (
        <QualityOptionPopover
          options={valuesOf(preset.qualities)}
          labels={labelsOf(preset.qualities)}
          value={displayQuality}
          onValueChange={setQuality}
        />
      )}

      {!isNil(preset.backgrounds) && !isNil(background) && (
        <OptionPopover
          label="Background"
          options={valuesOf(preset.backgrounds)}
          labels={labelsOf(preset.backgrounds)}
          value={background}
          onValueChange={setBackground}
          icon={<Layers2 size={14} aria-hidden />}
          optionIcon={backgroundIcon}
          contentClassName="max-h-[min(60vh,22rem)] overflow-y-auto"
        />
      )}

      {!isNil(preset.complexities) && <ComplexityChip options={preset.complexities} />}
      {!isNil(preset.local) && <ImageLocalOptions options={preset.local} />}
      <ImageSeedChip />
    </>
  )
}
