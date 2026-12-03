'use client'

import { appVersion } from '@/core/app-version'
import { toastError } from '@/lib/notify'
import { platform } from '@/lib/platform'

import { WEBSITE_URL } from './links'

const SOURCE_URL = 'https://github.com/jefoce/unplatform-ai'

const LINK_CLASSES =
  'text-xxs text-fg-2 hover:text-fg hover:underline focus-visible:text-fg focus-visible:underline'

function handleLicense(): void {
  void platform.openLicense().catch((error: unknown) => {
    toastError(error, 'Could not open the license')
  })
}

function handleSource(): void {
  void platform.openExternal(SOURCE_URL).catch((error: unknown) => {
    toastError(error, 'Could not open the source code')
  })
}

function handleWebsite(): void {
  void platform.openExternal(WEBSITE_URL).catch((error: unknown) => {
    toastError(error, 'Could not open the website')
  })
}

function handleNotices(): void {
  void platform.openNotices().catch((error: unknown) => {
    toastError(error, 'Could not open the notices')
  })
}

function handleThirdPartyLicenses(): void {
  void platform.openThirdPartyLicenses().catch((error: unknown) => {
    toastError(error, 'Could not open the third-party licenses')
  })
}

interface AboutSectionProps {
  version: string
}

/**
 * License line and the website, license, source, notices and licenses links
 * at the bottom of Settings.
 */
export function AboutSection(props: AboutSectionProps) {
  const shownVersion = appVersion() ?? props.version

  return (
    <div className="space-y-1 border-t border-line pt-3">
      <p className="text-xxs text-fg-2">Unplatform AI {shownVersion}, Copyright (c) 2026 jefoce</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={LINK_CLASSES} onClick={handleWebsite}>
          Unplatform website
        </button>
        <button type="button" className={LINK_CLASSES} onClick={handleLicense}>
          Licensed under AGPL-3.0
        </button>
        <button type="button" className={LINK_CLASSES} onClick={handleSource}>
          Source code
        </button>
        <button type="button" className={LINK_CLASSES} onClick={handleNotices}>
          Third-party notices
        </button>
        <button type="button" className={LINK_CLASSES} onClick={handleThirdPartyLicenses}>
          Third-party licenses
        </button>
      </div>
    </div>
  )
}
