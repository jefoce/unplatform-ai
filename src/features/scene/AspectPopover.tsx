'use client'

import { CLIP_ASPECTS, type ClipAspect } from '@/core/scene/clip'
import { AspectRow } from '@/features/generator/options/AspectRow'
import { SettingsTrigger } from '@/features/generator/options/SettingsTrigger'
import { Popover, PopoverContent } from '@/ui/Popover'
import { RatioIcon } from '@/ui/RatioIcon'

interface AspectPopoverProps {
  aspect: ClipAspect
  className?: string
  onChange: (aspect: ClipAspect) => void
}

/** The aspect list of the Video tab. */
export function AspectPopover(props: AspectPopoverProps) {
  const { aspect, className } = props

  return (
    <Popover>
      <SettingsTrigger
        ariaLabel={`Aspect ratio ${aspect}`}
        tooltip={`Aspect: ${aspect}`}
        className={className}
      >
        <RatioIcon ratio={aspect} size={16} />
        {aspect}
      </SettingsTrigger>
      <PopoverContent align="center" className="w-40 space-y-1">
        {CLIP_ASPECTS.map((option) => {
          return (
            <AspectRow
              key={option}
              option={option}
              isSelected={option === aspect}
              isAllowed
              onSelect={props.onChange}
            />
          )
        })}
      </PopoverContent>
    </Popover>
  )
}
