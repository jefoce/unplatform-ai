'use client'

import { useEffect } from 'react'

import { applyOpenRecordAtVersion } from '@/features/shared/open-record-at-version'
import { registerOpenRecordAtVersion } from '@/lib/open-record-at-version'

/**
 * Answers open-at-version requests while the feed viewer is mounted.
 */
export function useOpenRecordAtVersion(): void {
  useEffect(() => {
    return registerOpenRecordAtVersion(applyOpenRecordAtVersion)
  }, [])
}
