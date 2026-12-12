/**
 * Inner radius for concentric corners.
 * Never below the control radius.
 */
export function innerRadius(outer, inset, min) {
  return Math.max(min, outer - inset)
}
