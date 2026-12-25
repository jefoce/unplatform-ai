import type { PictureStats } from '@/core/grade/grade'
import { GRADE_PREVIEW_PX } from '@/core/grade/preview'
import { drawFrame, loadPicture } from '@/features/tools/grade/grade-frame'
import { thumbUrl } from '@/lib/api/media-urls'

import { timelineGradeWorker } from './preview/grade-tables'

const PICTURE_WIDTH = 480

/** Colors of a source, which Match needs to know before it can change them. */
export async function measureSource(ref: string): Promise<PictureStats> {
  const image = await loadPicture(thumbUrl({ ref, w: PICTURE_WIDTH }))
  const size = { width: image.naturalWidth, height: image.naturalHeight }
  const picture = drawFrame({ source: image, size, shortSide: GRADE_PREVIEW_PX.slow })

  return timelineGradeWorker().measure(picture)
}
