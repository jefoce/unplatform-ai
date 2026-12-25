import { type Grade, GradeSchema } from '@/core/grade/grade'
import { type GradeLook, type GradeLookCreate, GradeLookSchema } from '@/core/grade/looks'
import { apiDelete, ApiError, apiPost, fetcher } from '@/lib/fetcher'

export const GRADE_LOOKS_KEY = '/api/grade-looks'

/**
 * Settings of a graded version, or null when it has none.
 */
export async function getVersionGrade(versionId: string): Promise<Grade | null> {
  try {
    return GradeSchema.parse(await fetcher<unknown>(`/api/grades/${encodeURIComponent(versionId)}`))
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null
    }

    throw error
  }
}

export async function listGradeLooks(): Promise<GradeLook[]> {
  return GradeLookSchema.array().parse(await fetcher<unknown>(GRADE_LOOKS_KEY))
}

export async function saveGradeLook(body: GradeLookCreate): Promise<GradeLook> {
  return GradeLookSchema.parse(await apiPost<unknown>(GRADE_LOOKS_KEY, body))
}

export function removeGradeLook(id: string): Promise<void> {
  return apiDelete<void>(`${GRADE_LOOKS_KEY}/${encodeURIComponent(id)}`)
}
