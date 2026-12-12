'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { useServerHealth } from '@/lib/api/health'
import { toastError } from '@/lib/notify'
import { platform } from '@/lib/platform'

import { WEBSITE_URL } from './links'
import {
  hasSeenWebsiteIntro,
  isE2eBuild,
  isWebsiteIntroRequested,
  markWebsiteIntroSeen,
  shouldShowWebsiteIntro,
} from './website-intro'

const INTRO_TOAST_ID = 'website-intro'
const INTRO_DURATION_MS = 10_000

function handleShowTour(): void {
  void platform.openExternal(WEBSITE_URL).catch((error: unknown) => {
    toastError(error, 'Could not open the website')
  })
}

function handleNotNow(): void {
  toast.dismiss(INTRO_TOAST_ID)
}

/**
 * Info toast on the first app open, inviting the user to a short tour.
 */
export function WebsiteIntroToast() {
  const { data } = useServerHealth()

  useEffect(() => {
    if (isNil(data)) {
      return
    }

    const shouldShow = shouldShowWebsiteIntro({
      hasSeen: hasSeenWebsiteIntro(),
      isDemo: data.demo,
      isE2eBuild: isE2eBuild(),
      isRequested: isWebsiteIntroRequested(),
    })

    if (!shouldShow) {
      return
    }

    markWebsiteIntroSeen()

    toast.info('New here? Take a short tour of the tools and what the app can do.', {
      id: INTRO_TOAST_ID,
      duration: INTRO_DURATION_MS,
      action: { label: 'Show me', onClick: handleShowTour },
      cancel: { label: 'Not now', onClick: handleNotNow },
    })
  }, [data])

  return null
}
