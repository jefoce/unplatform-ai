import { isNonEmptyString } from '../guards'

export interface ParentVersionCandidates {
  fromVersionId: string | null
  viewedVersionId: string | null
  coverVersionId: string | null
}

/**
 * Parent for a tool run: the explicit choice, then the version open in the
 * stage, then the record cover. Null when the record has no stack yet.
 */
export function resolveParentVersion(candidates: ParentVersionCandidates): string | null {
  const { fromVersionId, viewedVersionId, coverVersionId } = candidates
  const ids = [fromVersionId, viewedVersionId, coverVersionId]

  return ids.find(isNonEmptyString) ?? null
}
