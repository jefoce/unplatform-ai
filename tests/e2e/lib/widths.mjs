/**
 * Picks the widths a selected set of cases can run at.
 * A --case filter skips a width with no selected case. The unfiltered run
 * still fails for a width with no cases, so a mis-tagged suite is caught.
 *
 * @param {{ runWidths: number[], cases: Array<{ widths: number[] }>, hasCaseFilter: boolean }} params
 */
export function selectRunWidths(params) {
  const { runWidths, cases, hasCaseFilter } = params

  if (!hasCaseFilter) {
    return runWidths
  }

  const selected = runWidths.filter((width) => {
    return cases.some((entry) => {
      return entry.widths.includes(width)
    })
  })

  if (selected.length === 0) {
    throw new Error('No selected case runs at any width')
  }

  return selected
}
