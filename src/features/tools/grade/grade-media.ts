import { isNil } from 'lodash-es'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import { GenerationRecordSchema } from '@/core/schemas/generation-record'
import { ImageRecordSchema } from '@/core/schemas/image-record'
import { isRecordSource, type ToolRecordSource, type ToolSource } from '@/core/schemas/tool-record'
import { fetchGenerationsByIds } from '@/lib/api/generations'
import { fetchImagePage, imagePageKey } from '@/lib/api/images'
import { mediaUrl } from '@/lib/api/media-urls'
import { imageItems } from '@/lib/feed/image-items'
import { videoItem } from '@/lib/feed/video-item'

interface MediaSourceParams {
  source: ToolSource
  versionId: string | null
}

async function outputSrc(source: ToolRecordSource): Promise<string> {
  const { recordId, outputId } = source

  if (source.recordKind === 'video') {
    const page = await fetchGenerationsByIds([recordId])

    return videoItem(GenerationRecordSchema.parse(page.items[0])).mediaSrc
  }

  const page = await fetchImagePage(imagePageKey({ ids: [recordId] }))
  const items = imageItems(ImageRecordSchema.parse(page.items[0]))

  const found = items.find((item) => {
    return item.id === outputId
  })

  return (found ?? items[0])?.mediaSrc ?? ''
}

/**
 * Address of the file behind a picked source: an upload, one version, or the saved output
 * of a record that was never edited.
 */
export async function mediaSrcOf(params: MediaSourceParams): Promise<string> {
  const { source, versionId } = params

  if (!isRecordSource(source)) {
    return mediaUrl(`uploads/${source.uploadId}`)
  }

  if (!isNil(versionId)) {
    return mediaUrl(editCoverRef({ recordId: source.recordId, versionId }))
  }

  return outputSrc(source)
}
