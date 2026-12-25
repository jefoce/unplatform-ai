/**
 * Place of a point button in a row without one. It only takes room when another row of the section
 * has a button, so all rows of a section end at the same edge.
 */
export function PointSpace() {
  return (
    <span
      aria-hidden
      className="hidden size-6 shrink-0 group-has-data-point-button/section:block"
    />
  )
}
