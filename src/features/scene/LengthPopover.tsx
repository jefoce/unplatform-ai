'use client'

import { Clock } from 'lucide-react'

import { MAX_CLIP_SECONDS, MIN_CLIP_SECONDS, QUICK_SECONDS } from '@/core/scene/clip'
import { DurationChip } from '@/features/generator/options/DurationChip'
import { SettingsTrigger } from '@/features/generator/options/SettingsTrigger'
import { Popover, PopoverContent } from '@/ui/Popover'
import { Slider } from '@/ui/Slider'

interface LengthPopoverProps {
  seconds: number
  className?: string
  onChange: (seconds: number) => void
}

/** Slider and quick chips, as the duration of a video. */
export function LengthPopover(props: LengthPopoverProps) {
  const { seconds, className } = props
  const text = `${String(seconds)}s`

  return (
    <Popover>
      <SettingsTrigger
        ariaLabel={`Duration ${text}`}
        tooltip={`Duration: ${text}`}
        className={className}
      >
        <Clock size={16} aria-hidden />
        {text}
      </SettingsTrigger>
      <PopoverContent align="start" className="w-64 space-y-3">
        <div className="flex items-center justify-between text-xs text-fg-2">
          <span>Duration</span>
          <span className="text-fg">{text}</span>
        </div>
        <Slider
          value={seconds}
          min={MIN_CLIP_SECONDS}
          max={MAX_CLIP_SECONDS}
          step={1}
          ariaLabel="Duration"
          onValueChange={props.onChange}
        />
        <div className="flex flex-wrap gap-1.5">
          {QUICK_SECONDS.map((value) => {
            return (
              <DurationChip
                key={value}
                value={value}
                duration={seconds}
                limit={MAX_CLIP_SECONDS}
                limitText=""
                onSelect={props.onChange}
              />
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
