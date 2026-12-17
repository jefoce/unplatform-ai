/**
 * Page targets left by earlier attached runs.
 * The current/app target is kept.
 */
export function stalePageTargetIds(targets, currentTargetId) {
  return targets
    .filter((target) => {
      return target.type === 'page' && target.targetId !== currentTargetId
    })
    .map((target) => {
      return target.targetId
    })
}
