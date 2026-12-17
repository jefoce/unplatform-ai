import { isNil } from 'lodash-es'

interface RectRefThumbProps {
  src: string | null
  refLabel: string | null
}

/**
 * Reference image inside a rect area, clipped to the sharp box.
 */
export function RectRefThumb(props: RectRefThumbProps) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden border-[1.5px] border-accent bg-page-2/20">
      {!isNil(props.src) && (
        // Sized by the server, matching the canvas thumb.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={props.src}
          alt={props.refLabel ?? ''}
          draggable={false}
          className="size-full object-contain"
        />
      )}
    </div>
  )
}
