import { Download, Heart, ImagePlus, RefreshCw } from 'lucide-react'

import type { PricingInfo } from '@/core/pricing/types'
import { addReferenceToActiveBar } from '@/features/image-generator/add-reference-to-active-bar'
import type { VideoGridItem } from '@/lib/feed/output-items'

import type { CardAction } from './card-action'
import { saveRecordVideo, toggleFavoriteId } from './record-actions'
import { regenerateItem } from './regenerate-actions'
import { videoRegenerateDescription } from './regenerate-confirm'

/** Heart and download for a completed video, regenerate for a failed record. */
interface VideoCardActionOptions {
  isPinHeart?: boolean
  pricing?: PricingInfo | null
}

export function videoCardActions(
  item: VideoGridItem,
  options: VideoCardActionOptions = {},
): CardAction[] {
  const { isPinHeart = false, pricing } = options

  if (item.status !== 'completed') {
    return [
      {
        key: 'regenerate',
        label: 'Regenerate',
        icon: RefreshCw,
        confirm: {
          label: 'Regenerate video',
          title: 'Regenerate?',
          description: videoRegenerateDescription(item.source, pricing),
          confirmLabel: 'Regenerate',
          isDanger: false,
          successMessage: null,
          onConfirm: () => {
            return regenerateItem(item)
          },
        },
      },
    ]
  }

  const handleFavorite = () => {
    void toggleFavoriteId(item.id, item.favorite)
  }

  const handleDownload = () => {
    void saveRecordVideo(item.source)
  }

  const handleReference = () => {
    void addReferenceToActiveBar(item)
  }

  const favoriteLabel = item.favorite ? 'Liked' : 'Like'

  return [
    {
      key: 'favorite',
      label: favoriteLabel,
      icon: Heart,
      onSelect: handleFavorite,
      isActive: item.favorite,
      isPinned: isPinHeart && item.favorite,
    },
    {
      key: 'download',
      label: 'Download',
      icon: Download,
      onSelect: handleDownload,
    },
    {
      key: 'reference',
      label: 'Reference',
      icon: ImagePlus,
      onSelect: handleReference,
    },
  ]
}
