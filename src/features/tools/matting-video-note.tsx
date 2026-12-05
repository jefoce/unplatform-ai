interface MattingVideoNoteProps {
  kind: 'image' | 'video'
}

/**
 * Video note under the remove background model row.
 */
export function MattingVideoNote(props: MattingVideoNoteProps) {
  if (props.kind !== 'video') {
    return null
  }

  return (
    <p data-matting-video-note className="px-2 text-xxs text-fg-3">
      Slower on long videos
    </p>
  )
}
