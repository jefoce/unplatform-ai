interface PanelHintProps {
  text: string
}

/** One line in the middle of a panel that has nothing to show. */
export function PanelHint(props: PanelHintProps) {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <p className="text-center text-xs text-fg-3">{props.text}</p>
    </div>
  )
}
