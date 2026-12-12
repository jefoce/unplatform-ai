/**
 * Formats every color flag on one line.
 * The runner prints only the first line of a case error, so a newline hides the rest.
 */
export function formatColorFlags(surface, flags) {
  const parts = flags.map((flag) => {
    const element = flag.element

    return `${flag.kind} ${flag.property} rgb(${flag.color}) on ${element.name} ${element.label} ${element.className}`
  })

  return `${surface} color flags: ${parts.join(' | ')}`
}
