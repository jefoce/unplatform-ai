interface ToolGroupHeaderProps {
  label: string
}

/**
 * Group heading inside a tool engine menu.
 */
export function ToolGroupHeader(props: ToolGroupHeaderProps) {
  return <p className="px-2 pt-1 text-xxs font-medium text-fg-3">{props.label}</p>
}
