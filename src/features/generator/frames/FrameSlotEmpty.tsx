import { Image as ImageIcon } from 'lucide-react'

interface FrameSlotEmptyProps {
  label: string
  isOptional?: boolean
}

/**
 * Icon and name of a slot without a file.
 */
export function FrameSlotEmpty(props: FrameSlotEmptyProps) {
  const { label, isOptional = true } = props

  return (
    <>
      <div
        data-center-content
        className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2"
      >
        <span className="flex size-10 items-center justify-center rounded-full bg-surface-2 text-fg-2 mix-blend-luminosity shadow-empty-icon">
          <ImageIcon size={16} aria-hidden />
        </span>
        <span className="cursor-default text-sm font-medium text-fg-2">{label}</span>
      </div>
      {isOptional && (
        <span className="pointer-events-none absolute top-0 right-0 concentric bg-surface-2 px-1.5 py-1 text-3xs font-normal text-fg-2">
          Optional
        </span>
      )}
    </>
  )
}
