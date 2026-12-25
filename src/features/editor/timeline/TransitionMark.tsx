import { Blend } from 'lucide-react'

interface TransitionMarkProps {
  width: number
}

/** Shaded overlap at the start of a clip that comes in with a transition. */
export function TransitionMark(props: TransitionMarkProps) {
  return (
    <div
      className="pointer-events-none absolute inset-y-0 left-0 flex items-center justify-center border-r border-accent bg-accent/25"
      style={{ width: props.width }}
    >
      <Blend size={12} className="shrink-0 text-accent" aria-hidden />
    </div>
  )
}
